/**
 * Assistant history (the web's history dialog): every request, failed ones
 * too, with what was said, the result, model, time, tokens and cost; Undo
 * for a run that changed something; Clear empties it.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { FlatList, View } from 'react-native'

import {
  assistantHistoryQueryOptions,
  clearAssistantHistory,
} from '@/server/assistant.functions'
import { NeedsDatabase } from '~/components/needs-database'
import { confirmDelete } from '~/components/tree'
import { useUndoRun } from '~/lib/jarvis'
import { useToast } from '~/ui/overlays'
import { Badge, Button, Card, Empty, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

export default function HistoryScreen() {
  return (
    <NeedsDatabase>
      <History />
    </NeedsDatabase>
  )
}

const usd = (n: number | null | undefined) => (n == null ? '–' : `$${n.toFixed(n < 0.01 ? 4 : 2)}`)

function History() {
  const { c } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const undo = useUndoRun()
  const history = useQuery(assistantHistoryQueryOptions)
  if (!history.data) return <Spinner />
  const { entries, totals } = history.data

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: 12, gap: 10 }}
      data={entries}
      keyExtractor={(e) => String(e.id)}
      ListHeaderComponent={
        <Card>
          <Text>
            {totals.requests} request{totals.requests === 1 ? '' : 's'} · {usd(totals.costUsd)}
            {totals.unpriced ? ` (+${totals.unpriced} unpriced)` : ''}
          </Text>
          <Text variant="small">
            {(totals.inputTokens ?? 0).toLocaleString()} tokens in ·{' '}
            {(totals.outputTokens ?? 0).toLocaleString()} out
          </Text>
          {entries.length > 0 && (
            <Button
              variant="outline"
              icon="trash-2"
              onPress={() =>
                confirmDelete('Clear the history?', 'What was created stays.', async () => {
                  await clearAssistantHistory()
                  await queryClient.invalidateQueries({ queryKey: ['assistant', 'history'] })
                })
              }
            >
              Clear history
            </Button>
          )}
        </Card>
      }
      ListEmptyComponent={<Empty icon="clock" title="No requests yet" />}
      renderItem={({ item }) => (
        <Card>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text variant="small" style={{ flex: 1 }}>
              {format(item.createdAt, 'EEE d MMM, HH:mm')} · {item.source}
            </Text>
            {!item.ok && <Badge color={c.destructive}>Failed</Badge>}
          </View>
          <Text style={{ fontWeight: '500' }}>{item.text}</Text>
          {item.result ? <Text variant="muted">{item.result}</Text> : null}
          <Text variant="small">
            {[
              item.model,
              item.durationMs != null ? `${(item.durationMs / 1000).toFixed(1)} s` : null,
              item.inputTokens != null ? `${item.inputTokens}/${item.outputTokens ?? 0} tokens` : null,
              usd(item.costUsd),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {item.undoable && item.runId && (
            <Button
              variant="outline"
              size="sm"
              icon="rotate-ccw"
              onPress={() =>
                void undo(item.runId!).then(
                  (r) => toast({ title: r.undone ? 'Undone' : 'Nothing to undo', type: 'success' }),
                  (e: unknown) => toast({ title: "Couldn't undo", description: String(e), type: 'error' }),
                )
              }
            >
              Undo
            </Button>
          )}
        </Card>
      )}
    />
  )
}
