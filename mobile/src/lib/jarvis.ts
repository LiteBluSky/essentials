import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import type { AssistantFound, AssistantItem, AssistantResult } from '@/lib/assistant'
import { refreshKey } from '@/lib/chat'
import { undoAssistantRun } from '@/server/assistant.functions'
import { openTarget, openUrl } from '~/lib/open'

/** The phone's clock and timezone, sent with every request ("tomorrow at
 * 3"). */
export function localNow() {
  return {
    now: new Date().toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  }
}

/** Refreshes what a run touched (every app, after an Undo). */
export function useRefreshApps() {
  const queryClient = useQueryClient()
  return useCallback(
    async (result?: AssistantResult | null) => {
      const apps = result
        ? new Set([
            ...result.created.map((c) => c.app),
            ...result.changed.map((c) => refreshKey(c.app)),
          ])
        : null
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const root = String(query.queryKey[0])
          if (root === 'connection' || root === 'settings') return false
          return apps === null || apps.has(root) || root === 'chat' || root === 'assistant'
        },
      })
    },
    [queryClient],
  )
}

/** Undoes a run, then refreshes every app. */
export function useUndoRun() {
  const refresh = useRefreshApps()
  return useCallback(
    async (runId: string) => {
      const result = await undoAssistantRun({ data: { runId } })
      await refresh(null)
      return result
    },
    [refresh],
  )
}

/** Opens something Jarvis created (not in another profile). */
export function openCreated(item: AssistantItem) {
  if (item.database) return
  openTarget({ app: item.app, kind: 'item', id: item.id })
}

/** Opens what Jarvis found. */
export function openFound(found: AssistantFound) {
  const match = found.match
  if (!match || found.database) return
  if (match.url) void openUrl(match.url)
  else openTarget({ app: match.app, kind: match.kind, id: match.id })
}
