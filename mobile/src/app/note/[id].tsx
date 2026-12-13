/**
 * A note, full screen (the web's note dialog): the preview (task boxes
 * toggle), or the editor: title, folder, a formatting toolbar and a
 * monospace text field where Enter continues lists. Leaving the editor
 * saves, like Esc on the web; a blank new note is simply not created.
 * `/note/new?folder=12` starts a new one.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router'
import { format } from 'date-fns'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'

import type { Note } from '@/db/schema'
import {
  continueList,
  indentLines,
  insertLink,
  lineContent,
  toggleLines,
  toggleTaskAt,
  toggleWrap,
} from '@/lib/notes/markdown-edit'
import type { Edit } from '@/lib/notes/markdown-edit'
import { noteInput } from '@/lib/notes/schemas'
import { buildTree, flattenFolders, folderPath, isNoteEmpty, noteLabel } from '@/lib/notes/tree'
import {
  createNote,
  deleteNote,
  notesTreeQueryOptions,
  updateNote,
  viewNote,
} from '@/server/notes.functions'
import { Markdown } from '~/components/markdown'
import { NeedsDatabase, useConnected } from '~/components/needs-database'
import { confirmDelete, folderOptions } from '~/components/tree'
import { Select, useToast } from '~/ui/overlays'
import { Button, Field, Input, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['notes', 'tree']

export default function NoteScreen() {
  return (
    <NeedsDatabase>
      <NotePage />
    </NeedsDatabase>
  )
}

function NotePage() {
  const params = useLocalSearchParams<{ id: string; folder?: string; edit?: string }>()
  const connected = useConnected()
  const query = useQuery({ ...notesTreeQueryOptions, enabled: connected })
  const isNew = params.id === 'new'
  const id = isNew ? null : Number(params.id)
  const note = query.data?.notes.find((n) => n.id === id) ?? null
  const [editing, setEditing] = useState(isNew || params.edit === '1')
  const viewed = useRef(false)

  useEffect(() => {
    if (id === null || viewed.current || !note) return
    viewed.current = true
    void viewNote({ data: { id } }).catch(() => undefined)
  }, [id, note])

  if (!query.data) return <Spinner />
  if (!isNew && !note) {
    return (
      <View style={{ padding: 24 }}>
        <Stack.Screen options={{ title: 'Note' }} />
        <Text variant="muted">This note is gone.</Text>
      </View>
    )
  }
  return editing ? (
    <NoteEditor
      note={note}
      folderId={note ? note.folderId : params.folder ? Number(params.folder) : null}
      onDone={(saved) => {
        if (!saved && !note) router.back()
        else if (isNew && saved) router.replace(`/note/${saved}`)
        else setEditing(false)
      }}
    />
  ) : (
    <NoteView note={note!} onEdit={() => setEditing(true)} />
  )
}

function NoteView({ note, onEdit }: { note: Note; onEdit: () => void }) {
  const { c } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery(notesTreeQueryOptions)
  const path = useMemo(() => {
    if (!query.data) return []
    return folderPath(buildTree(query.data.folders, query.data.notes), note.folderId)
  }, [query.data, note.folderId])

  async function toggle(offset: number) {
    const body = toggleTaskAt(note.body, offset)
    if (body === null) return
    queryClient.setQueryData(KEY, (old: typeof query.data) =>
      old ? { ...old, notes: old.notes.map((n) => (n.id === note.id ? { ...n, body } : n)) } : old,
    )
    try {
      await updateNote({
        data: { id: note.id, title: note.title, body, folderId: note.folderId },
      })
    } catch (e) {
      toast({ title: "Couldn't save", description: String(e), type: 'error' })
    }
    await queryClient.invalidateQueries({ queryKey: KEY })
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <Button
                variant="ghost"
                size="icon"
                icon="copy"
                accessibilityLabel="Copy text"
                onPress={() => {
                  void Clipboard.setStringAsync(note.body)
                  toast({ title: 'Copied', type: 'success' })
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                icon="trash-2"
                accessibilityLabel="Delete"
                onPress={() =>
                  confirmDelete(
                    `Delete "${noteLabel(note)}"?`,
                    'It stays in the bin for a day.',
                    async () => {
                      await deleteNote({ data: { id: note.id } })
                      await queryClient.invalidateQueries({ queryKey: KEY })
                      router.back()
                    },
                  )
                }
              />
              <Button variant="ghost" size="icon" icon="edit-2" accessibilityLabel="Edit" onPress={onEdit} />
            </View>
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 48 }}
      >
        <Text variant="small">
          {[...path, `edited ${format(note.updatedAt, 'd MMM yyyy, HH:mm')}`].join(' · ')}
        </Text>
        {note.title !== '' && (
          <Text style={{ fontSize: 26, fontWeight: '700', marginBottom: 8 }} selectable>
            {note.title}
          </Text>
        )}
        {note.body.trim() ? (
          <Markdown text={note.body} onToggleTask={(offset) => void toggle(offset)} />
        ) : (
          <Text variant="muted">Empty note. Tap ✎ to write.</Text>
        )}
      </ScrollView>
    </>
  )
}

type Tool = { icon?: string; label: string; edit: (sel: { value: string; start: number; end: number }) => Edit }

const TOOLS: Array<Tool> = [
  { label: 'B', edit: (s) => toggleWrap(lineContent(s), '**') },
  { label: 'I', edit: (s) => toggleWrap(lineContent(s), '*') },
  { label: 'S', edit: (s) => toggleWrap(lineContent(s), '~~') },
  { label: '`', edit: (s) => toggleWrap(lineContent(s), '`') },
  { label: 'H', edit: (s) => toggleLines(s, 'heading') },
  { label: '•', edit: (s) => toggleLines(s, 'bullet') },
  { label: '1.', edit: (s) => toggleLines(s, 'number') },
  { label: '☐', edit: (s) => toggleLines(s, 'task') },
  { label: '❝', edit: (s) => toggleLines(s, 'quote') },
  { label: '🔗', edit: (s) => insertLink(s) },
  { label: '⇥', edit: (s) => indentLines(s, false) },
  { label: '⇤', edit: (s) => indentLines(s, true) },
]

function apply(value: string, edit: Edit) {
  return value.slice(0, edit.start) + edit.text + value.slice(edit.end)
}

function NoteEditor({
  note,
  folderId: initialFolder,
  onDone,
}: {
  note: Note | null
  folderId: number | null
  /** The saved note's id, or null when nothing was saved. */
  onDone: (saved: number | null) => void
}) {
  const { c } = useTheme()
  const toast = useToast()
  const navigation = useNavigation()
  const queryClient = useQueryClient()
  const query = useQuery(notesTreeQueryOptions)
  const [title, setTitle] = useState(note?.title ?? '')
  const [body, setBody] = useState(note?.body ?? '')
  const [folderId, setFolderId] = useState<number | null>(initialFolder)
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>()
  const [busy, setBusy] = useState(false)
  const latest = useRef({ title, body, folderId })
  useEffect(() => {
    latest.current = { title, body, folderId }
  }, [title, body, folderId])
  const done = useRef(false)
  const bodyRef = useRef<ComponentRef<typeof TextInput>>(null)

  const folders = useMemo(
    () => (query.data ? flattenFolders(buildTree(query.data.folders, query.data.notes)) : []),
    [query.data],
  )

  async function save(): Promise<number | null> {
    const input = latest.current
    const parsed = noteInput.safeParse(input)
    if (!parsed.success) {
      toast({ title: parsed.error.issues[0]?.message ?? "Couldn't save", type: 'error' })
      return null
    }
    if (note) {
      if (
        note.title === parsed.data.title &&
        note.body === parsed.data.body &&
        note.folderId === parsed.data.folderId
      ) {
        return note.id
      }
      await updateNote({ data: { ...parsed.data, id: note.id } })
      return note.id
    }
    if (isNoteEmpty(parsed.data)) return null
    const created = await createNote({ data: parsed.data })
    return created.id
  }

  async function finish() {
    if (done.current) return
    setBusy(true)
    try {
      const saved = await save()
      done.current = true
      await queryClient.invalidateQueries({ queryKey: KEY })
      onDone(saved)
    } catch (e) {
      toast({
        title: "Couldn't save the note",
        description: e instanceof Error ? e.message : String(e),
        type: 'error',
      })
    } finally {
      setBusy(false)
    }
  }

  // Going back saves too (Esc / clicking outside on the web).
  useEffect(
    () =>
      (
        navigation as unknown as {
          addListener: (event: 'beforeRemove', listener: () => void) => () => void
        }
      ).addListener('beforeRemove', () => {
        if (done.current) return
        done.current = true
        void save()
          .then(() => queryClient.invalidateQueries({ queryKey: KEY }))
          .catch((e: unknown) =>
            toast({ title: "Couldn't save the note", description: String(e), type: 'error' }),
          )
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation],
  )

  function run(edit: Edit) {
    setBody((value) => apply(value, edit))
    const sel = { start: edit.selStart, end: edit.selEnd }
    setSelection(sel)
    setForced(sel)
    bodyRef.current?.focus()
  }

  function onChangeBody(next: string) {
    setForced(undefined)
    const { start, end } = selection
    // Enter: continue the list / checklist (or end it on an empty item).
    if (next === body.slice(0, start) + '\n' + body.slice(end)) {
      const edit = continueList({ value: body, start, end })
      if (edit) return run(edit)
    }
    setBody(next)
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: note ? 'Edit note' : 'New note',
          headerRight: () => (
            <Button size="sm" loading={busy} onPress={() => void finish()}>
              Done
            </Button>
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <Input
          value={title}
          onChangeText={setTitle}
          placeholder="Title (optional)"
          style={{ fontSize: 18, fontWeight: '600' }}
          returnKeyType="next"
          onSubmitEditing={() => bodyRef.current?.focus()}
          submitBehavior="submit"
        />
        <Field label="Folder">
          <Select
            title="Folder"
            value={folderId}
            options={folderOptions(folders)}
            onChange={setFolderId}
          />
        </Field>
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: 4 }}>
          {TOOLS.map((tool) => (
            <Button
              key={tool.label}
              variant="outline"
              size="sm"
              onPress={() => run(tool.edit({ value: body, ...selection }))}
            >
              {tool.label}
            </Button>
          ))}
        </ScrollView>
        <TextInput
          ref={bodyRef}
          value={body}
          onChangeText={onChangeBody}
          onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
          selection={forced}
          multiline
          autoFocus={!note && title === ''}
          placeholder="Write in markdown… (@ links to an item)"
          placeholderTextColor={c.mutedForeground}
          textAlignVertical="top"
          style={[
            styles.body,
            { color: c.foreground, borderColor: c.input, backgroundColor: c.background },
          ]}
        />
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  body: {
    minHeight: 360,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontFamily: 'monospace',
    fontSize: 15,
    lineHeight: 22,
  },
})
