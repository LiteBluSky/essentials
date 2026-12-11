import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { QueryClient } from '@tanstack/react-query'

import { attachmentMeta } from '@/lib/attachments'
import type { Attachment } from '@/lib/attachments'
import { refreshKey, streamInto } from '@/lib/chat'
import type { PendingMessage } from '@/lib/chat'
import { streamChatMessage } from '@/lib/chat-stream'
import {
  cancelActivity,
  finishActivity,
  startActivity,
  wasCancelled,
} from '@/lib/jarvis-activity'
import { createSpeaker, stopSpeaking } from '@/lib/speech'
import { assistantHistoryQueryOptions } from '@/server/assistant.functions'
import {
  chatConversationsQueryOptions,
  chatMessagesQueryOptions,
} from '@/server/chat.functions'

// Jarvis's state for the whole page, in the browser, outside any route:
// the panel (open, its conversation), what's typed in each box (text, files,
// web search) and the messages on their way. Switching apps unmounts a
// page's prompt but not this, so a box keeps its draft and an answer keeps
// streaming into whichever view shows it (the panel, Chat) — nothing resets.
//
// Kept across reloads (localStorage): the panel's open state and
// conversation, and each box's text. Files and running requests aren't.

/** Where a chat message is sent from: the desktop panel, or Chat's page. */
export type ChatSlot = 'panel' | 'chat'

export type Draft = {
  text: string
  files: Array<Attachment>
  webSearch: boolean
}

const EMPTY_DRAFT: Draft = { text: '', files: [], webSearch: false }

type Run = { requestId: string; pending: PendingMessage }

type JarvisState = {
  panelOpen: boolean
  panelConversation: number | null
  /** Per box: `field` (Ask Jarvis), `panel`, `chat:<id|new>`. */
  drafts: Partial<Record<string, Draft>>
  /** A chat message on its way, per slot. */
  runs: Partial<Record<ChatSlot, Run>>
  /** The Ask Jarvis field's request, while it runs. */
  ask: { requestId: string; web: boolean } | null
  setPanelOpen: (open: boolean) => void
  setPanelConversation: (id: number | null) => void
  setDraft: (key: string, patch: Partial<Draft>) => void
  setAsk: (ask: JarvisState['ask']) => void
}

export const useJarvis = create<JarvisState>()(
  persist(
    (set) => ({
      panelOpen: true,
      panelConversation: null,
      drafts: {},
      runs: {},
      ask: null,
      setPanelOpen: (panelOpen) => set({ panelOpen }),
      setPanelConversation: (panelConversation) => set({ panelConversation }),
      setDraft: (key, patch) =>
        set((s) => ({
          drafts: {
            ...s.drafts,
            [key]: { ...EMPTY_DRAFT, ...s.drafts[key], ...patch },
          },
        })),
      setAsk: (ask) => set({ ask }),
    }),
    {
      name: 'jarvis',
      storage: createJSONStorage(() => localStorage),
      // Read once hydrated (see `JarvisStore` in __root.tsx), so the first
      // render in the browser matches the server's.
      skipHydration: true,
      partialize: (s) => ({
        panelOpen: s.panelOpen,
        panelConversation: s.panelConversation,
        drafts: Object.fromEntries(
          Object.entries(s.drafts).flatMap(([k, d]) =>
            d?.text ? [[k, { ...EMPTY_DRAFT, text: d.text }]] : [],
          ),
        ),
      }),
    },
  ),
)

/** A box's draft (text, files, web search). */
export function useDraft(key: string) {
  const draft = useJarvis((s) => s.drafts[key]) ?? EMPTY_DRAFT
  const setDraft = useJarvis((s) => s.setDraft)
  return [draft, (patch: Partial<Draft>) => setDraft(key, patch)] as const
}

/** The chat box's draft key: one per conversation, plus the new chat. */
export function chatDraftKey(conversationId: number | null | undefined) {
  return `chat:${conversationId ?? 'new'}`
}

function setRun(slot: ChatSlot, run: Run | undefined) {
  useJarvis.setState((s) => ({ runs: { ...s.runs, [slot]: run } }))
}

/**
 * Sends a chat message from a slot and streams the answer into the store
 * (`runs[slot].pending`), however the pages change meanwhile. Resolves with
 * the saved conversation's id, or null when it failed or was stopped (its
 * text and files then go back into `draftKey`). `seen` says whether the
 * slot's view is on screen when it ends (else the Jarvis bar offers "Open
 * in Chat").
 */
export async function sendChat({
  slot,
  conversationId,
  text,
  webSearch,
  files,
  draftKey,
  queryClient,
  seen,
  onError,
  speak = false,
}: {
  slot: ChatSlot
  conversationId: number | null
  text: string
  webSearch: boolean
  files: Array<Attachment>
  draftKey: string
  queryClient: QueryClient
  seen: () => boolean
  onError: (message: string) => void
  /** Started by voice: the answer is read aloud as it comes in. */
  speak?: boolean
}): Promise<number | null> {
  if (useJarvis.getState().runs[slot]) return null
  stopSpeaking()
  const speaker = speak ? createSpeaker(text) : null
  const { requestId, signal } = startActivity({ web: webSearch })
  setRun(slot, {
    requestId,
    pending: { text, files: attachmentMeta(files), answer: '', tool: null },
  })
  let conversation: number | null = null
  let failure: string | undefined
  try {
    const { conversationId: id, apps } = await streamChatMessage(
      {
        conversationId,
        text,
        attachments: files,
        now: new Date().toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        webSearch,
        requestId,
      },
      (event) => {
        const run = useJarvis.getState().runs[slot]
        if (run?.requestId !== requestId) return
        if (event.type === 'text') speaker?.push(event.delta)
        const pending = streamInto(run.pending, event)
        if (pending) setRun(slot, { requestId, pending })
      },
      signal,
    )
    conversation = id
    speaker?.end()
    // Load the saved conversation before dropping the pending bubble.
    await queryClient.fetchQuery({
      ...chatMessagesQueryOptions(id),
      staleTime: 0,
    })
    if (slot === 'panel') useJarvis.getState().setPanelConversation(id)
    void queryClient.invalidateQueries(chatConversationsQueryOptions)
    void queryClient.invalidateQueries(assistantHistoryQueryOptions)
    for (const app of new Set(apps.map(refreshKey))) {
      void queryClient.invalidateQueries({ queryKey: [app] })
    }
    return id
  } catch (error) {
    speaker?.stop()
    // Failed or stopped: the message goes back into its box.
    const draft = useJarvis.getState().drafts[draftKey]
    if (!draft?.text && !draft?.files.length) {
      useJarvis.getState().setDraft(draftKey, { text, files })
    }
    if (!wasCancelled(requestId)) {
      failure = error instanceof Error ? error.message : String(error)
      onError(failure)
    }
    return null
  } finally {
    finishActivity(requestId, {
      seen: seen(),
      conversationId: conversation,
      error: failure,
    })
    setRun(slot, undefined)
  }
}

/** Stop: calls a slot's message off (what it changed is undone). */
export function cancelChat(slot: ChatSlot) {
  const run = useJarvis.getState().runs[slot]
  if (run) stopSpeaking()
  return run ? cancelActivity(run.requestId) : false
}
