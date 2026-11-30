import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { AnimatePresence, motion } from 'motion/react'
import {
  MessagesSquareIcon,
  PanelRightCloseIcon,
  SparklesIcon,
  SquarePenIcon,
} from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'

import { overlayOpen } from '@/components/app-switcher'
import { ChatComposer, ChatThread } from '@/components/chat/chat-thread'
import { rememberConversation } from '@/lib/chat'
import type { Attachment } from '@/lib/attachments'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { cancelChat, sendChat, useJarvis } from '@/stores/jarvis'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { focusChatComposer, isNewChatKey, isShortcut } from '@/lib/shortcuts'
import { useMentionOpener } from '@/lib/jarvis-mention'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { chatMessagesQueryOptions } from '@/server/chat.functions'
import { ShortcutKey } from '@/components/shortcut-key'

// Desktop (`xl` and up): Jarvis as a chat panel floating on the right of
// every app with the Ask Jarvis field, instead of the field in the page.
// It's a real conversation (Chat's thread, markers with Open / Undo, and
// composer), carried on across requests and pages until "New"; the same
// conversation shows in Chat. Collapsed, it's a round button in the corner.
// The page makes room for it (styles.css: body:has([data-jarvis-sidebar])).
// Mounted once for the whole app (__root.tsx), never per page, so switching
// apps doesn't touch it; its state is in the Jarvis store (stores/jarvis.ts).

const DESKTOP = '(min-width: 80rem)'

/** Whether the sidebar is the Jarvis shown (xl and up); false on the
 * server and below `xl`. */
/** Below `lg` (phones): the Ask Jarvis field floats at the bottom, mounted
 * once for the whole app (`PhoneAssistant`). False on the server. */
export function usePhoneAssistant() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(PHONE)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
}

const PHONE = '(width < 64rem)'

export function useDesktopAssistant() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(DESKTOP)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  )
}

export function AssistantSidebar() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const desktop = useDesktopAssistant()
  const { data: available = false } = useQuery(assistantEnabledQueryOptions)
  // Chat is the conversation itself: no panel there (it keeps its state).
  const onChat = useLocation({ select: (l) => l.pathname.startsWith('/chat') })
  const enabled = available && !onChat
  const panel = useRef<HTMLElement>(null)
  const open = useJarvis((s) => s.panelOpen)
  const conversationId = useJarvis((s) => s.panelConversation)
  const run = useJarvis((s) => s.runs.panel)
  const setOpen = useJarvis((s) => s.setPanelOpen)
  const startOver = useJarvis((s) => s.setPanelConversation)
  const shown = enabled && desktop && open

  const { data: messages = [] } = useQuery({
    ...chatMessagesQueryOptions(conversationId ?? 0),
    enabled: desktop && conversationId !== null,
  })

  // After the panel's entrance has mounted its box.
  const withBox = (fn: (box: HTMLElement) => void) =>
    setTimeout(() => {
      if (panel.current) fn(panel.current)
    }, 30)

  // `s` focuses the message box (opening the panel first), Shift+S hides
  // the panel; not while typing or with a dialog open.
  useEffect(() => {
    if (!enabled || !desktop) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (overlayOpen()) return
      const hide = isShortcut(e, 'global.hideAssistant')
      if (!hide && !isShortcut(e, 'global.assistant')) return
      e.preventDefault()
      if (hide) {
        setOpen(false)
        return
      }
      setOpen(true)
      withBox((box) => box.querySelector('textarea')?.focus())
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled, desktop])

  // An item mentioned from the global search while the panel is closed:
  // open it, then its box takes the mention.
  useMentionOpener(
    enabled && desktop && !open,
    () =>
      new Promise((resolve) => {
        setOpen(true)
        withBox((box) => resolve(box.querySelector('textarea')))
      }),
  )

  // Ctrl+Shift+O, even while typing: a new conversation in the panel
  // (opening it), or below `xl` (no panel) a new chat in Chat.
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isNewChatKey(e) || overlayOpen()) return
      e.preventDefault()
      if (!desktop) {
        rememberConversation(null) // A new chat, not the last one open.
        void navigate({ to: '/chat', search: {} }).then(() =>
          focusChatComposer(),
        )
        return
      }
      setOpen(true)
      startOver(null)
      withBox((box) => focusChatComposer(box))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const onSend = (text: string, webSearch: boolean, files: Array<Attachment>) =>
    void sendChat({
      slot: 'panel',
      // A conversation deleted meanwhile (or expired) starts a new one.
      conversationId: messages.length ? conversationId : null,
      text,
      webSearch,
      files,
      draftKey: 'panel',
      queryClient,
      // Seen if the panel is still on screen when the answer is in.
      seen: () =>
        useJarvis.getState().panelOpen &&
        !window.location.pathname.startsWith('/chat'),
      onError: (message) =>
        toast.add({
          title: "Couldn't send that",
          description: message,
          type: 'error',
        }),
    })

  const pending = run?.pending ?? null
  const empty = messages.length === 0 && !pending
  if (!available) return null

  return (
    <TooltipProvider>
      {/* Marks the room the panel takes (styles.css) at once on open and
          close, so the page glides over while the panel animates. */}
      <div hidden data-jarvis-sidebar data-open={shown} />
      <AnimatePresence initial={false}>
        {/* Collapsed: a round button in the corner. */}
        {enabled && !open && (
          <motion.div
            key="fab"
            className="fixed right-5 bottom-5 z-30 max-xl:hidden"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={SPRING}
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-lg"
                    className="rounded-full shadow-lg"
                    aria-label={`Open ${ASSISTANT_NAME}`}
                    onClick={() => setOpen(true)}
                  />
                }
              >
                <SparklesIcon />
              </TooltipTrigger>
              <TooltipContent side="left">
                {ASSISTANT_NAME} <ShortcutKey id="global.assistant" />
              </TooltipContent>
            </Tooltip>
          </motion.div>
        )}
        {enabled && open && (
          <motion.aside
            key="panel"
            ref={panel}
            aria-label={ASSISTANT_NAME}
            className="fixed top-3 right-3 bottom-3 z-30 flex w-96 flex-col overflow-hidden rounded-2xl border bg-background/80 shadow-xl backdrop-blur-xl max-xl:hidden"
            initial={{ opacity: 0, x: 32, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 32, scale: 0.98 }}
            transition={SPRING}
          >
            <header className="flex items-center gap-2 px-4 pt-3 pb-2">
              <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <SparklesIcon className="size-4" />
              </span>
              <h2 className="flex-1 font-medium">{ASSISTANT_NAME}</h2>
              <SidebarButton
                label="New conversation"
                disabled={conversationId === null || !!run}
                onClick={() => startOver(null)}
              >
                <SquarePenIcon />
              </SidebarButton>
              <SidebarButton
                label="Open in Chat"
                disabled={conversationId === null}
                onClick={() =>
                  void navigate({
                    to: '/chat',
                    search: { c: conversationId ?? undefined },
                  })
                }
              >
                <MessagesSquareIcon />
              </SidebarButton>
              <SidebarButton label="Hide" onClick={() => setOpen(false)}>
                <PanelRightCloseIcon />
              </SidebarButton>
            </header>

            <div className="min-h-0 flex-1">
              {empty ? (
                <div className="flex h-full flex-col justify-end p-4">
                  <p className="text-sm text-muted-foreground">
                    Ask {ASSISTANT_NAME} to add, find or change anything: tasks,
                    notes, links, contacts, the calendar or money.
                  </p>
                </div>
              ) : (
                <ChatThread
                  messages={messages}
                  pending={pending}
                  className="px-3"
                />
              )}
            </div>

            <div className="p-3 pt-0">
              <ChatComposer
                draftKey="panel"
                busy={!!run}
                onSend={onSend}
                onCancel={() => cancelChat('panel')}
                // `s` is handled here (it opens the panel too).
                enabled={false}
                mentions={desktop}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </TooltipProvider>
  )
}

const SPRING = { type: 'spring', stiffness: 420, damping: 36 } as const

function SidebarButton({
  label,
  children,
  ...props
}: {
  label: string
  children: React.ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
