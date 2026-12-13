/**
 * Notes (the web app's /notes): Recent / Most viewed, the search, the folder
 * tree. A note opens full screen (`/note/[id]`).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import type { Note } from '@/db/schema'
import {
  buildTree,
  childIds,
  filterTree,
  flattenFolders,
  noteLabel,
  noteSnippet,
  quickNotes,
} from '@/lib/notes/tree'
import type { FolderNode } from '@/lib/notes/tree'
import {
  createFolder,
  deleteFolder,
  deleteFromBin,
  deleteNote,
  emptyBin,
  moveTreeItem,
  notesBinQueryOptions,
  notesTreeQueryOptions,
  restoreFromBin,
  updateFolder,
} from '@/server/notes.functions'
import { AppScreen, SearchBox, useHeaderActions } from '~/components/app-screen'
import { BinSheet } from '~/components/bin-sheet'
import { ancestry, useFolderApp } from '~/components/folder-app'
import { useConnected } from '~/components/needs-database'
import { FolderTree, ItemRow, confirmDelete, useExpanded } from '~/components/tree'
import { useOpenTarget } from '~/lib/open'
import { useMenu, useToast } from '~/ui/overlays'
import { Empty, Icon, SectionTitle, Spinner } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['notes', 'tree']

export default function NotesScreen() {
  return (
    <AppScreen>
      <Notes />
    </AppScreen>
  )
}

const openNote = (id: number) => router.push(`/note/${id}`)
const newNote = (folderId: number | null) =>
  router.push(folderId === null ? '/note/new' : `/note/new?folder=${folderId}`)

function Notes() {
  const { c } = useTheme()
  const connected = useConnected()
  const openMenu = useMenu()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ ...notesTreeQueryOptions, enabled: connected })
  const { expanded, toggle, open: openFolders } = useExpanded('notes')
  const [search, setSearch] = useState('')
  const [binOpen, setBinOpen] = useState(false)

  const tree = useMemo(
    () => (query.data ? buildTree(query.data.folders, query.data.notes) : null),
    [query.data],
  )
  const shown = useMemo(() => (tree ? filterTree(tree, search) : null), [tree, search])
  const quick = useMemo(() => (query.data ? quickNotes(query.data.notes) : null), [query.data])

  const folders = useFolderApp<FolderNode, 'note'>({
    treeKey: KEY,
    noun: 'note',
    countOf: (node) => node.noteCount,
    siblingIds: (kind, parentId) => (tree ? childIds(tree, kind, parentId) : []),
    flatten: (exclude) => (tree ? flattenFolders(tree, exclude) : []),
    createFolder,
    updateFolder,
    deleteFolder,
    move: moveTreeItem,
    onNewItem: newNote,
    onFolderCreated: (parentId) => parentId !== null && openFolders([parentId]),
  })

  useHeaderActions([
    { icon: 'trash', label: 'Bin', onPress: () => setBinOpen(true) },
    { icon: 'folder-plus', label: 'New folder', onPress: () => folders.newFolder() },
    { icon: 'plus', label: 'New note', onPress: () => newNote(null) },
  ])

  useOpenTarget(
    'notes',
    (target) => {
      if (target.kind === 'item') openNote(target.id)
      else if (query.data) {
        setSearch('')
        openFolders(ancestry(query.data.folders, target.id))
      }
    },
    !!query.data,
  )

  function noteMenu(note: Note) {
    openMenu({
      title: noteLabel(note),
      items: [
        { label: 'Open', icon: 'eye', onPress: () => openNote(note.id) },
        {
          label: 'Edit / move',
          icon: 'edit-2',
          onPress: () => router.push(`/note/${note.id}?edit=1`),
        },
        {
          label: 'Copy text',
          icon: 'copy',
          onPress: () => {
            void Clipboard.setStringAsync(note.body)
            toast({ title: 'Copied', type: 'success' })
          },
        },
        ...(search ? [] : folders.moveItems('note', note.id, note.folderId)),
        {
          label: 'Delete',
          icon: 'trash-2',
          destructive: true,
          onPress: () =>
            confirmDelete(`Delete "${noteLabel(note)}"?`, 'It stays in the bin for a day.', async () => {
              try {
                await deleteNote({ data: { id: note.id } })
              } catch (e) {
                toast({ title: "Couldn't delete it", description: String(e), type: 'error' })
              }
              await queryClient.invalidateQueries({ queryKey: KEY })
              await queryClient.invalidateQueries({ queryKey: ['notes', 'bin'] })
            }),
        },
      ],
    })
  }

  const renderNote = (note: Note, depth: number) => (
    <ItemRow
      depth={depth}
      left={<Icon name="file-text" size={18} color={c.mutedForeground} />}
      title={noteLabel(note)}
      subtitle={note.title ? noteSnippet(note.body, 80) : undefined}
      onPress={() => openNote(note.id)}
      onMenu={() => noteMenu(note)}
    />
  )

  if (!shown || !quick) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  const header = (
    <View style={{ padding: 12, gap: 10 }}>
      {!search && quick.recent.length > 0 && (
        <View>
          <SectionTitle>Recent</SectionTitle>
          {quick.recent.map((note) => (
            <View key={note.id} style={{ marginLeft: -34 }}>
              {renderNote(note, 0)}
            </View>
          ))}
        </View>
      )}
      {!search && quick.popular.length > 0 && (
        <View>
          <SectionTitle>Most viewed</SectionTitle>
          {quick.popular.map((note) => (
            <View key={note.id} style={{ marginLeft: -34 }}>
              {renderNote(note, 0)}
            </View>
          ))}
        </View>
      )}
      <SearchBox value={search} onChange={setSearch} placeholder="Search notes" />
    </View>
  )

  return (
    <>
      <FolderTree
        folders={shown.folders}
        items={shown.notes}
        itemsOf={(node) => node.notes}
        countOf={(node) => node.noteCount}
        expanded={expanded}
        forceOpen={search !== ''}
        onToggle={toggle}
        onFolderMenu={folders.folderMenu}
        renderItem={renderNote}
        header={header}
        empty={
          shown.folders.length === 0 && shown.notes.length === 0 ? (
            <Empty
              icon="file-text"
              title={search ? 'Nothing matches' : 'No notes yet'}
              description={search ? undefined : 'Tap + to write one.'}
            />
          ) : undefined
        }
      />
      {folders.folderSheet}
      <BinSheet
        open={binOpen}
        onClose={() => setBinOpen(false)}
        queryOptions={notesBinQueryOptions}
        treeKey={KEY}
        label={(row) => noteLabel(row)}
        restore={restoreFromBin}
        remove={deleteFromBin}
        empty={emptyBin}
      />
    </>
  )
}
