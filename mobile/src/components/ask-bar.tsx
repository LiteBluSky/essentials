/**
 * Ask Jarvis (the web's field at the bottom on phones): a sentence, sent
 * with the phone's time. What was created / found / changed comes back as
 * toasts with Open and Undo; an answer as a toast with Open in Chat. Stop
 * calls it off (and undoes what it had done).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Crypto from 'expo-crypto'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { ASSISTANT_NAME } from '@/lib/assistant'
import { plainReferences } from '@/lib/references'
import {
  askAssistant,
  assistantEnabledQueryOptions,
  cancelAssistant,
} from '@/server/assistant.functions'
import { useConnected } from '~/components/needs-database'
import { localNow, openCreated, openFound, useRefreshApps, useUndoRun } from '~/lib/jarvis'
import { useToast } from '~/ui/overlays'
import { Icon, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

export function AskBar() {
  const connected = useConnected()
  const enabled = useQuery({ ...assistantEnabledQueryOptions, enabled: connected })
  if (enabled.data !== true) return null
  return <Ask />
}

function Ask() {
  const { c } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const refresh = useRefreshApps()
  const undo = useUndoRun()
  const [text, setText] = useState('')
  const [webSearch, setWebSearch] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef<string | null>(null)

  async function send() {
    const sentence = text.trim()
    if (!sentence || busy) return
    const requestId = Crypto.randomUUID()
    request.current = requestId
    setBusy(true)
    const web = webSearch
    setWebSearch(false)
    try {
      const result = await askAssistant({
        data: { text: sentence, ...localNow(), webSearch: web, requestId },
      })
      if (request.current !== requestId) return
      setText('')
      await refresh(result)
      await queryClient.invalidateQueries({ queryKey: ['assistant', 'history'] })

      const openChat = result.conversationId
        ? { label: 'Open in Chat', onPress: () => router.navigate(`/chat?c=${result.conversationId}`) }
        : undefined
      for (const item of result.created) {
        toast({
          title: `${item.app === 'tasks' ? 'Task' : 'Note'} added`,
          description: [item.title, item.folder ? `in ${item.folder}` : null, item.database ? `in ${item.database}` : null]
            .filter(Boolean)
            .join(' · '),
          type: 'success',
          action: item.database ? undefined : { label: 'Open', onPress: () => openCreated(item) },
        })
      }
      const [first, ...others] = result.found
      if (first) {
        if (first.match) openFound(first)
        else toast({ title: `Couldn't find "${first.query}"`, type: 'error' })
      }
      for (const found of others) {
        if (!found.match) continue
        toast({
          title: found.match.label,
          description: found.match.path || undefined,
          action: { label: 'Open', onPress: () => openFound(found) },
        })
      }
      if (result.changed.length > 0) {
        const runId = result.runId
        toast({
          title: `${result.changed.length} change${result.changed.length === 1 ? '' : 's'}`,
          description: result.changed
            .slice(0, 5)
            .map((ch) => `${ch.op === 'delete' ? 'Deleted' : ch.op === 'create' ? 'Created' : 'Changed'}: ${ch.label}${ch.detail ? ` (${ch.detail})` : ''}`)
            .join('\n'),
          type: 'success',
          action: runId
            ? {
                label: 'Undo',
                onPress: () =>
                  void undo(runId).then(
                    (r) => toast({ title: r.undone ? 'Undone' : 'Nothing to undo', type: 'success' }),
                    (e: unknown) => toast({ title: "Couldn't undo", description: String(e), type: 'error' }),
                  ),
              }
            : undefined,
        })
      }
      const nothingElse = result.created.length + result.found.length + result.changed.length === 0
      if (result.answer && nothingElse) {
        if (web && result.conversationId) {
          router.navigate(`/chat?c=${result.conversationId}`)
        } else {
          toast({ title: ASSISTANT_NAME, description: plainReferences(result.answer), action: openChat })
        }
      }
    } catch (e) {
      if (request.current !== requestId) return
      toast({
        title: `${ASSISTANT_NAME} couldn't do that`,
        description: e instanceof Error ? e.message : String(e),
        type: 'error',
      })
    } finally {
      if (request.current === requestId) {
        request.current = null
        setBusy(false)
      }
    }
  }

  function stop() {
    const id = request.current
    if (!id) return
    request.current = null
    setBusy(false)
    void cancelAssistant({ data: { requestId: id } }).catch(() => undefined)
  }

  return (
    <View style={[styles.dock, { backgroundColor: c.background, borderColor: c.border }]}>
      <View style={[styles.field, { borderColor: c.input, backgroundColor: c.card }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={`Ask ${ASSISTANT_NAME} anything… (@ links to an item)`}
          placeholderTextColor={c.mutedForeground}
          multiline
          editable={!busy}
          style={{ color: c.foreground, fontSize: 15, maxHeight: 120, paddingVertical: 4 }}
        />
        <View style={styles.row}>
          <Pressable
            hitSlop={8}
            accessibilityLabel="Search the web for this request"
            accessibilityState={{ selected: webSearch }}
            onPress={() => setWebSearch((v) => !v)}
          >
            <Icon name="globe" size={18} color={webSearch ? c.primary : c.mutedForeground} />
          </Pressable>
          {busy && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Spinner />
              <Text variant="small">{webSearch ? 'Searching the web…' : 'Thinking…'}</Text>
            </View>
          )}
          <View style={{ flex: busy ? 0 : 1 }} />
          <Pressable
            accessibilityLabel={busy ? 'Stop' : 'Send'}
            onPress={busy ? stop : () => void send()}
            disabled={!busy && !text.trim()}
            style={[
              styles.send,
              { backgroundColor: c.primary, opacity: !busy && !text.trim() ? 0.4 : 1 },
            ]}
          >
            <Icon name={busy ? 'square' : 'arrow-up'} size={16} color={c.primaryForeground} />
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  dock: { padding: 8, borderTopWidth: StyleSheet.hairlineWidth },
  field: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  send: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
