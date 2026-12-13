/**
 * Chat (the web app's /chat): conversations with Jarvis about everything
 * stored. One conversation per `?c=<id>` (none = new); the last one open is
 * reopened. A turn runs the same tool loop as the web (not streamed here:
 * the answer shows when it's done); Stop calls it off and undoes what it
 * did. Each answer can be saved as a note, and its changes undone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native'

import { ASSISTANT_NAME } from '@/lib/assistant'
import { messageActions } from '@/lib/chat'
import type { ChatMessageView } from '@/lib/chat'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { sendMessage } from '@/server/chat.server'
import {
  chatConversationsQueryOptions,
  chatMessagesQueryOptions,
  deleteConversation,
  saveAnswerAsNote,
} from '@/server/chat.functions'
import { AppScreen, useHeaderActions } from '~/components/app-screen'
import { Markdown } from '~/components/markdown'
import { useConnected } from '~/components/needs-database'
import { ReferenceText } from '~/components/reference'
import { confirmDelete } from '~/components/tree'
import { localNow, openCreated, openFound, useRefreshApps, useUndoRun } from '~/lib/jarvis'
import { openTarget } from '~/lib/open'
import { Sheet, useToast } from '~/ui/overlays'
import { Badge, Button, Empty, Icon, Separator, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const LAST_KEY = 'chat:conversation'

export default function ChatScreen() {
  return (
    <AppScreen ask={false}>
      <Chat />
    </AppScreen>
  )
}

function Chat() {
  const connected = useConnected()
  const enabled = useQuery({ ...assistantEnabledQueryOptions, enabled: connected })
  const params = useLocalSearchParams<{ c?: string }>()
  const [listOpen, setListOpen] = useState(false)
  const id = params.c ? Number(params.c) : null
  const restored = useRef(false)

  // Coming back reopens the conversation that was open.
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    if (id !== null) return
    void AsyncStorage.getItem(LAST_KEY).then((saved) => {
      if (saved) router.setParams({ c: saved })
    })
  }, [id])
  useEffect(() => {
    if (id !== null) void AsyncStorage.setItem(LAST_KEY, String(id))
  }, [id])

  const open = (next: number | null) => {
    if (next === null) void AsyncStorage.removeItem(LAST_KEY)
    router.setParams({ c: next === null ? undefined : String(next) })
  }

  useHeaderActions([
    { icon: 'list', label: 'Conversations', onPress: () => setListOpen(true) },
    { icon: 'edit', label: 'New chat', onPress: () => open(null) },
  ])

  if (enabled.data === false) {
    return (
      <Empty
        icon="message-square"
        title="Add an API key"
        description={`${ASSISTANT_NAME} needs an API key: Settings → ${ASSISTANT_NAME}, or import the web app's settings.`}
      >
        <Button icon="settings" onPress={() => router.push('/settings')}>
          Settings
        </Button>
      </Empty>
    )
  }

  return (
    <>
      <Thread key={id ?? 'new'} id={id} onCreated={(next) => open(next)} />
      <Conversations
        open={listOpen}
        current={id}
        onClose={() => setListOpen(false)}
        onPick={(next) => {
          setListOpen(false)
          open(next)
        }}
      />
    </>
  )
}

function Thread({ id, onCreated }: { id: number | null; onCreated: (id: number) => void }) {
  const { c } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const refresh = useRefreshApps()
  const messages = useQuery({ ...chatMessagesQueryOptions(id ?? 0), enabled: id !== null })
  const [text, setText] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [webSearch, setWebSearch] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const list = useRef<FlatList<ChatMessageView>>(null)

  const rows = id === null ? [] : (messages.data ?? [])

  async function send() {
    const sentence = text.trim()
    if (!sentence || pending !== null) return
    const controller = new AbortController()
    abort.current = controller
    setPending(sentence)
    setText('')
    const web = webSearch
    setWebSearch(false)
    try {
      const turn = await sendMessage(
        { conversationId: id, text: sentence, ...localNow(), webSearch: web },
        undefined,
        controller.signal,
      )
      await refresh(turn.result)
      await queryClient.invalidateQueries({ queryKey: ['chat'] })
      await queryClient.invalidateQueries({ queryKey: ['assistant', 'history'] })
      if (id === null) onCreated(turn.conversationId)
    } catch (e) {
      if (controller.signal.aborted) setText(sentence)
      else {
        toast({
          title: `${ASSISTANT_NAME} couldn't answer`,
          description: e instanceof Error ? e.message : String(e),
          type: 'error',
        })
        setText(sentence)
      }
    } finally {
      if (abort.current === controller) abort.current = null
      setPending(null)
    }
  }

  useEffect(() => {
    if (rows.length || pending) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50)
  }, [rows.length, pending])

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={90}>
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: 12, gap: 12, flexGrow: 1 }}
        ListEmptyComponent={
          pending === null && !messages.isLoading ? (
            <Empty
              icon="message-square"
              title={`Ask ${ASSISTANT_NAME}`}
              description="About anything you've stored: find, add, change or sum things up. Every change can be undone."
            />
          ) : undefined
        }
        renderItem={({ item }) => <Message message={item} />}
        ListFooterComponent={
          pending !== null ? (
            <View style={{ gap: 12 }}>
              <UserBubble text={pending} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Spinner />
                <Text variant="muted">{`${ASSISTANT_NAME} is thinking…`}</Text>
              </View>
            </View>
          ) : undefined
        }
      />
      <View style={[styles.composer, { borderColor: c.border, backgroundColor: c.background }]}>
        <View style={[styles.field, { borderColor: c.input, backgroundColor: c.card }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={`Ask ${ASSISTANT_NAME} anything… (@ links to an item)`}
            placeholderTextColor={c.mutedForeground}
            multiline
            style={{ color: c.foreground, fontSize: 15, maxHeight: 140, paddingVertical: 4 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable
              hitSlop={8}
              accessibilityLabel="Search the web for this message"
              onPress={() => setWebSearch((v) => !v)}
            >
              <Icon name="globe" size={18} color={webSearch ? c.primary : c.mutedForeground} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable
              accessibilityLabel={pending !== null ? 'Stop' : 'Send'}
              onPress={pending !== null ? () => abort.current?.abort() : () => void send()}
              disabled={pending === null && !text.trim()}
              style={[
                styles.send,
                {
                  backgroundColor: c.primary,
                  opacity: pending === null && !text.trim() ? 0.4 : 1,
                },
              ]}
            >
              <Icon
                name={pending !== null ? 'square' : 'arrow-up'}
                size={16}
                color={c.primaryForeground}
              />
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}

function UserBubble({ text }: { text: string }) {
  const { c } = useTheme()
  return (
    <View style={[styles.bubble, { backgroundColor: c.secondary }]}>
      <ReferenceText text={text} />
    </View>
  )
}

function Message({ message }: { message: ChatMessageView }) {
  const { c } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const undo = useUndoRun()
  const [busy, setBusy] = useState(false)
  if (message.role === 'user') return <UserBubble text={message.content} />
  const actions = messageActions(message)

  async function undoChanges() {
    if (!message.runId) return
    setBusy(true)
    try {
      const result = await undo(message.runId)
      toast({
        title: result.undone ? 'Changes undone' : 'Nothing to undo',
        description: result.skipped.length ? result.skipped.join('\n') : undefined,
        type: 'success',
      })
      await queryClient.invalidateQueries({ queryKey: ['chat'] })
    } catch (e) {
      toast({ title: "Couldn't undo", description: String(e), type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function saveNote() {
    try {
      const note = await saveAnswerAsNote({ data: { id: message.id } })
      await queryClient.invalidateQueries({ queryKey: ['notes'] })
      toast({
        title: 'Saved as a note',
        description: `${note.title} · in ${note.folder}`,
        type: 'success',
        action: {
          label: 'Open',
          onPress: () => openTarget({ app: 'notes', kind: 'item', id: note.id }),
        },
      })
    } catch (e) {
      toast({ title: "Couldn't save it", description: String(e), type: 'error' })
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {message.error ? (
        <Text style={{ color: c.destructive }}>{message.content}</Text>
      ) : (
        <Markdown text={message.content} />
      )}
      {actions && (
        <View style={{ gap: 6 }}>
          {actions.created.map((item) => (
            <Marker
              key={`c-${item.app}-${item.id}`}
              icon="plus-circle"
              label={`${item.app === 'tasks' ? 'Task' : 'Note'}: ${item.title}`}
              detail={item.database ? `in ${item.database}` : item.folder}
              onOpen={item.database ? undefined : () => openCreated(item)}
            />
          ))}
          {actions.found.map((found, i) => (
            <Marker
              key={`f-${i}`}
              icon="search"
              label={found.match ? found.match.label : `Couldn't find "${found.query}"`}
              detail={found.database ? `in ${found.database}` : found.match?.path}
              onOpen={found.match && !found.database ? () => openFound(found) : undefined}
            />
          ))}
          {actions.changed.map((change, i) => (
            <Marker
              key={`ch-${i}`}
              icon={change.op === 'delete' ? 'trash-2' : change.op === 'create' ? 'plus-circle' : 'edit-2'}
              label={change.label}
              detail={[change.detail, change.database ? `in ${change.database}` : null]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <Text variant="small">{format(message.createdAt, 'HH:mm')}</Text>
        {!message.error && (
          <Button variant="ghost" size="sm" icon="file-plus" onPress={() => void saveNote()}>
            Save as note
          </Button>
        )}
        {message.runId &&
          (message.undoable ? (
            <Button variant="ghost" size="sm" icon="rotate-ccw" loading={busy} onPress={() => void undoChanges()}>
              Undo changes
            </Button>
          ) : actions?.changed.length ? (
            <Badge>Changes undone</Badge>
          ) : null)}
      </View>
    </View>
  )
}

function Marker({
  icon,
  label,
  detail,
  onOpen,
}: {
  icon: 'plus-circle' | 'search' | 'trash-2' | 'edit-2'
  label: string
  detail?: string
  onOpen?: () => void
}) {
  const { c } = useTheme()
  return (
    <View style={[styles.marker, { borderColor: c.border }]}>
      <Icon name={icon} size={15} color={c.mutedForeground} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1}>{label}</Text>
        {detail ? <Text variant="small">{detail}</Text> : null}
      </View>
      {onOpen && (
        <Button variant="outline" size="sm" onPress={onOpen}>
          Open
        </Button>
      )}
    </View>
  )
}

function Conversations({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean
  current: number | null
  onClose: () => void
  onPick: (id: number | null) => void
}) {
  const { c } = useTheme()
  const queryClient = useQueryClient()
  const list = useQuery({ ...chatConversationsQueryOptions, enabled: open })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Conversations"
      description="Kept for a week after their last message."
      footer={
        <Button icon="edit" onPress={() => onPick(null)}>
          New chat
        </Button>
      }
    >
      {list.data?.length === 0 && <Text variant="muted">No conversations yet.</Text>}
      {list.data?.map((conv, i) => (
        <View key={conv.id}>
          {i > 0 && <Separator />}
          <Pressable
            onPress={() => onPick(conv.id)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 8,
              backgroundColor: conv.id === current ? c.muted : undefined,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1}>{conv.title || 'New chat'}</Text>
              <Text variant="small">{format(conv.updatedAt, 'EEE d MMM, HH:mm')}</Text>
            </View>
            <Button
              variant="ghost"
              size="icon"
              icon="trash-2"
              accessibilityLabel="Delete"
              onPress={() =>
                confirmDelete('Delete this conversation?', conv.title, async () => {
                  await deleteConversation({ data: { id: conv.id } })
                  await queryClient.invalidateQueries({ queryKey: ['chat'] })
                  if (conv.id === current) onPick(null)
                })
              }
            />
          </Pressable>
        </View>
      ))}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  composer: { padding: 8, borderTopWidth: StyleSheet.hairlineWidth },
  field: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 4 },
  send: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bubble: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  marker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
})
