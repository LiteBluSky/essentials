import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { format } from 'date-fns'
import { ArrowUpIcon, SquareIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  useDesktopAssistant,
  usePhoneAssistant,
} from '@/components/assistant-sidebar'
import { overlayOpen } from '@/components/app-switcher'
import {
  AttachButton,
  AttachmentChips,
  DropHint,
} from '@/components/attachments'
import { DictateButton } from '@/components/dictate-button'
import { WebSearchToggle } from '@/components/web-search-toggle'
import { MobileDock } from '@/components/mobile-dock'
import { ReferenceText } from '@/components/reference'
import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { toast } from '@/components/ui/toast'
import { ASSISTANT_NAME, UNSORTED_FOLDER } from '@/lib/assistant'
import { refreshKey } from '@/lib/chat'
import type {
  AssistantFound,
  AssistantItem,
  ChangeSummary,
} from '@/lib/assistant'
import { requestOpen } from '@/lib/global-search'
import { cn } from '@/lib/utils'
import type { SearchTarget } from '@/lib/global-search'
import { useMentionTarget } from '@/lib/jarvis-mention'
import {
  cancelActivity,
  finishActivity,
  startActivity,
  wasCancelled,
} from '@/lib/jarvis-activity'
import { useDraft, useJarvis } from '@/stores/jarvis'
import { useDictation } from '@/hooks/use-dictation'
import { appendText, useVoiceMessage } from '@/hooks/use-voice-message'
import {
  pastedFiles,
  useAttachments,
  useFileDrop,
} from '@/hooks/use-attachments'
import type { Attachment } from '@/lib/attachments'
import { useOpenInProfile } from '@/hooks/use-open-in-profile'
import { useRequestHistory } from '@/hooks/use-request-history'
import { useUndoRun } from '@/hooks/use-undo-run'
import { speak, stopSpeaking, unlockSpeech } from '@/lib/speech'
import {
  askAssistant,
  assistantEnabledQueryOptions,
  assistantHistoryQueryOptions,
} from '@/server/assistant.functions'
import { isShortcut } from '@/lib/shortcuts'
import { ShortcutKey } from '@/components/shortcut-key'
import { Hint } from '@/components/hint'

/**
 * The "Tell me…" field at the top of every app: type (or dictate: the mic
 * button, or the phone keyboard's) a task, reminder or note, Enter, and the assistant
 * files it in a fitting folder (else "Unsorted") in Tasks / Notes. Only shown when the server has
 * an LLM key. Not focused on its own: Ctrl+` (while `enabled`: no dialog
 * open) or a tap goes in, Esc hands the keys back to the tree.
 */
export function AssistantBox({
  enabled,
  phonesOnly = false,
}: {
  enabled: boolean
  /** Only the floating field on phones (below `lg`) and the panel from
   * `xl`: nothing in between (Calendar and Finances keep their room). */
  phonesOnly?: boolean
}) {
  const { data: available } = useSuspenseQuery(assistantEnabledQueryOptions)
  const desktop = useDesktopAssistant()
  const phone = usePhoneAssistant()
  // Phones (`PhoneAssistant`) and desktop (`AssistantSidebar`) have theirs
  // mounted once in __root.tsx, so switching apps never redraws them; only
  // the in-between widths (`lg` to `xl`) have the field in the page.
  if (!available || phonesOnly) return null
  return (
    <div className="max-lg:hidden xl:hidden">
      <AssistantField enabled={enabled && !desktop && !phone} />
    </div>
  )
}

/**
 * Phones (below `lg`): the dock at the bottom of the screen, mounted once
 * for the whole app (__root.tsx), not per page, so it stays put while
 * switching apps (no flicker, no jump): the Ask Jarvis field (with an API
 * key; not on Chat, which has its own box above the dock), then the apps
 * (`PhoneNav`, in `MobileDock`). Ctrl+` is off while a dialog or menu is open.
 */
export function PhoneAssistant() {
  const { data: available = false } = useQuery(assistantEnabledQueryOptions)
  const phone = usePhoneAssistant()
  const onChat = useLocation({ select: (l) => l.pathname.startsWith('/chat') })
  return (
    <div className="lg:hidden">
      <MobileDock>
        {available && !onChat ? (
          <AssistantField enabled={phone} inDock />
        ) : null}
      </MobileDock>
    </div>
  )
}

function AssistantField({
  enabled,
  inDock = false,
}: {
  enabled: boolean
  /** Phones' dock: one line until it's used. */
  inDock?: boolean
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const openInProfile = useOpenInProfile()
  const ref = useRef<HTMLTextAreaElement>(null)
  const focus = useHeldFocus()
  // The draft and the running request are in Jarvis's store
  // (stores/jarvis.ts): switching apps remounts this field, and it comes
  // back as it was (text, files, still thinking).
  const [draft, setDraft] = useDraft('field')
  const { text, webSearch } = draft
  const setText = (value: string) => setDraft({ text: value })
  // Web search for the next request only (off again once it's sent).
  const setWebSearch = (on: boolean) => setDraft({ webSearch: on })
  const running = useJarvis((s) => s.ask)
  const history = useRequestHistory()
  // Files for the next request; kept until it went through (like the text).
  const attachments = useAttachments('field')
  const dragging = useFileDrop(
    enabled,
    (files) => void attachments.add(voice.takeAudio(files)),
  )
  // A voice message is sent as soon as it's transcribed (after anything
  // already typed), showing in the field while Jarvis works on it.
  const voice = useVoiceMessage({
    draftKey: 'field',
    onTranscript: (said) => {
      const sentence = appendText(
        useJarvis.getState().drafts.field?.text ?? '',
        said,
      )
      setText(sentence)
      send(sentence)
    },
  })
  // Dictated (not typed): the answer is read aloud, like a voice message's.
  const dictated = useRef(false)
  const dictation = useDictation({
    onText: (value) => {
      dictated.current = true
      setText(value)
    },
    onError: (message) =>
      toast.add({
        title: "Couldn't listen",
        description: message,
        type: 'error',
      }),
  })

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+`: into the field, or out of it again (even while typing).
      if (e.defaultPrevented || !isShortcut(e, 'global.assistant')) return
      if (overlayOpen() || !ref.current?.offsetParent) return
      e.preventDefault()
      if (document.activeElement === ref.current) ref.current.blur()
      else ref.current.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])
  // Items mentioned from the global search land here when it's on screen.
  useMentionTarget(ref, enabled)

  const undo = useUndoRun()
  const ask = useMutation({
    mutationFn: ({
      sentence,
      web,
      files,
      requestId,
    }: {
      sentence: string
      web: boolean
      files: Array<Attachment>
      requestId: string
      /** Started by voice: the answer is read aloud. */
      speak: boolean
    }) =>
      askAssistant({
        data: {
          text: sentence,
          attachments: files,
          now: new Date().toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          webSearch: web,
          requestId,
        },
      }),
    onSuccess: async (
      { created, found, changed, runId, answer, conversationId },
      { web, speak: aloud, sentence },
    ) => {
      if (aloud) {
        speak(spokenResult({ answer, created, found, changed }), sentence)
      }
      useJarvis
        .getState()
        .setDraft('field', { text: '', files: [], webSearch: false })
      history.reset()
      await Promise.all(
        [...new Set([...created, ...changed].map((item) => item.app))].map(
          // Every query of the app (the Calendar's isn't a tree).
          (app) =>
            queryClient.invalidateQueries({
              queryKey: [refreshKey(app)],
            }),
        ),
      )
      // Edits / deletions: one toast saying what changed, with Undo.
      if (changed.length) {
        toast.add({
          title: answer ? (
            <ReferenceText>{answer}</ReferenceText>
          ) : (
            `${changed.length} change${changed.length === 1 ? '' : 's'} made`
          ),
          description: changeLines(changed),
          type: 'success',
          timeout: 10_000,
          ...(runId && {
            actionProps: {
              children: 'Undo',
              onClick: () => undo.mutate(runId),
            },
          }),
        })
      } else if (!created.length && !found.length && answer) {
        // A web answer (long, with its sources as links) doesn't fit a
        // toast: it opens in Chat, where it was saved.
        if (web && conversationId) {
          void navigate({ to: '/chat', search: { c: conversationId } })
          return
        }
        // A question answered: just say it.
        toast.add({
          title: <ReferenceText>{answer.slice(0, 300)}</ReferenceText>,
          timeout: 10_000,
          ...(conversationId && {
            actionProps: {
              children: 'Open in Chat',
              onClick: () =>
                void navigate({ to: '/chat', search: { c: conversationId } }),
            },
          }),
        })
      }
      // The first thing found opens straight away; any others are offered.
      found.forEach((entry, i) => showFound(entry, i === 0))
      for (const item of created) {
        toast.add({
          title: itemTitle(item),
          description: itemDetail(item),
          type: 'success',
          // Made in another profile: Open switches to it first (not for
          // results saved before profiles were tracked by id).
          ...((!item.database || item.databaseId !== undefined) && {
            actionProps: {
              children: 'Open',
              onClick: () =>
                openTarget(
                  { app: item.app, kind: 'item', id: item.id },
                  item.databaseId,
                ),
            },
          }),
        })
      }
    },
    // Every request (failed ones too) is in the history, and saved as a chat.
    onSettled: (data, error, { requestId }) => {
      const { ask: current, setAsk } = useJarvis.getState()
      if (current?.requestId === requestId) setAsk(null)
      // Its toasts show on whichever page is open: always seen.
      finishActivity(requestId, {
        seen: true,
        conversationId: data?.conversationId ?? null,
        error: error?.message,
      })
      return Promise.all([
        queryClient.invalidateQueries(assistantHistoryQueryOptions),
        queryClient.invalidateQueries({ queryKey: ['chat'] }),
      ])
    },
    onError: (error, { requestId }) => {
      // Stopped by the user: already said so.
      if (wasCancelled(requestId)) return
      toast.add({
        title: "Couldn't do that",
        description: error.message,
        type: 'error',
      })
    },
  })

  // Stopped (here, by Esc or from the Jarvis indicator): the request is
  // called off (what it had already changed is put back) and the sentence
  // stays in the field, to fix and send again. The indicator says so.
  const cancel = () => {
    const current = useJarvis.getState().ask
    if (!current) return
    cancelActivity(current.requestId)
    stopSpeaking()
    useJarvis.getState().setAsk(null)
    requestAnimationFrame(() => ref.current?.focus())
  }
  const cancelRef = useRef(cancel)
  cancelRef.current = cancel
  // Esc stops it too (the field is disabled meanwhile, so it can't hear it).
  // On `document`, so it comes before the Esc that dismisses toasts
  // (`ToastEscape`, on `window`): a toast on screen doesn't keep Esc from
  // stopping the request.
  const pending = running !== null
  useEffect(() => {
    if (!pending) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || overlayOpen()) return
      e.preventDefault()
      cancelRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pending])
  // A focused field that's disabled (while Jarvis works) or a button that's
  // swapped out (Send → Stop) loses the focus without a blur event, so the
  // dock's field would stay open after the answer: once it's in, it only
  // counts as focused if it really is.
  const formRef = useRef<HTMLFormElement>(null)
  const resetFocus = focus.reset
  useEffect(() => {
    if (pending || !inDock) return
    if (!formRef.current?.contains(document.activeElement)) resetFocus()
  }, [pending, inDock, resetFocus])

  /** Opens it here, or in the profile it's in (switched to first). */
  const openTarget = (target: SearchTarget, profile?: number | null) => {
    if (profile !== undefined) {
      void openInProfile({ profile, to: `/${target.app}`, target })
      return
    }
    requestOpen(target)
    void navigate({ to: `/${target.app}` })
  }

  const openMatch = (
    match: NonNullable<AssistantFound['match']>,
    profile?: number | null,
  ) => openTarget({ app: match.app, kind: match.kind, id: match.id }, profile)

  const showFound = (
    { query, match, database, databaseId }: AssistantFound,
    openNow: boolean,
  ) => {
    if (!match) {
      toast.add({
        title: `Couldn't find “${query}”`,
        description: 'Try other words, or search everything with z.',
        type: 'warning',
      })
      return
    }
    const where = [
      database && `In ${database}`,
      APP_LABEL[match.app],
      match.path,
    ]
      .filter(Boolean)
      .join(' › ')
    if (database && !match.url) {
      // In another profile: offered (opening it switches profile), never
      // opened on its own.
      toast.add({
        title: match.label,
        description: where,
        ...(databaseId !== undefined && {
          actionProps: {
            children: `Open in ${database}`,
            onClick: () => openMatch(match, databaseId),
          },
        }),
      })
      return
    }
    if (match.url) {
      // A link opens in a new tab, unless the browser blocks a tab opened
      // this long after the click: then it's a button in the toast. (Not
      // 'noopener': window.open would then always return null.)
      const url = match.url
      const tab = openNow ? window.open(url, '_blank') : null
      if (tab) {
        tab.opener = null
        return
      }
      toast.add({
        title: match.label,
        description: url,
        actionProps: {
          children: 'Open link',
          onClick: () => window.open(url, '_blank', 'noopener'),
        },
      })
      return
    }
    if (openNow) {
      openMatch(match)
      return
    }
    toast.add({
      title: match.label,
      description: where,
      actionProps: { children: 'Open', onClick: () => openMatch(match) },
    })
  }

  const canSend =
    (!!text.trim() || attachments.files.length > 0) && !attachments.reading
  /** `said`: a voice message's text (with what was typed before it). */
  const send = (said?: string) => {
    const sentence = (said ?? text).trim()
    if (pending || attachments.reading) return
    if (!sentence && !attachments.files.length) return
    // A voice message, or dictated: the answer is read aloud.
    const aloud = said !== undefined || dictated.current
    dictated.current = false
    if (aloud && said === undefined) unlockSpeech()
    else stopSpeaking()
    // The dock's field lets go (the phone's keyboard drops), so it folds
    // back to one line once the answer is in.
    if (inDock && formRef.current?.contains(document.activeElement)) {
      ;(document.activeElement as HTMLElement).blur()
    }
    dictation.stop()
    voice.cancel()
    const { requestId } = startActivity({ web: webSearch })
    useJarvis.getState().setAsk({ requestId, web: webSearch })
    ask.mutate({
      sentence,
      web: webSearch,
      files: attachments.files,
      requestId,
      speak: aloud,
    })
    setWebSearch(false)
  }

  // Laid out exactly like Chat's box (ChatComposer): the field, then a row
  // with the mic and the send button. On phones it floats at the bottom
  // (in PhoneAssistant's MobileDock).
  // There it rests as a single line, to leave the page its room, and opens
  // (its buttons show) once it's tapped or has something going on.
  const open =
    !inDock ||
    focus.within ||
    !!text ||
    webSearch ||
    pending ||
    attachments.files.length > 0 ||
    attachments.reading ||
    dictation.listening ||
    voice.state !== 'idle'
  const field = (
    <form
      ref={formRef}
      className="relative"
      data-jarvis-typing={(inDock && focus.within) || undefined}
      {...focus.props}
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <InputGroup>
        <InputGroupTextarea
          ref={ref}
          rows={1}
          className="max-h-48 min-h-10 overflow-y-auto max-lg:min-h-11 max-lg:px-3.5 max-lg:py-2.5"
          aria-label={`Ask ${ASSISTANT_NAME}: a task, a reminder, a note or a question`}
          placeholder={
            open
              ? `Ask ${ASSISTANT_NAME} anything… (@ links to an item)`
              : `Ask ${ASSISTANT_NAME} anything…`
          }
          enterKeyHint="send"
          value={text}
          disabled={pending}
          onChange={(e) => {
            if (!e.target.value) dictated.current = false
            setText(e.target.value)
          }}
          onPaste={(e) => {
            const files = pastedFiles(e)
            if (!files) return
            e.preventDefault()
            void attachments.add(voice.takeAudio(files))
          }}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              if (voice.recording) voice.finish()
              else send()
            } else if (e.key === 'Escape') {
              if (voice.recording) {
                // Drops the recording; the field keeps its focus.
                e.preventDefault()
                voice.cancel()
                return
              }
              dictation.finish()
              e.currentTarget.blur()
            } else if (
              (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
              !e.shiftKey &&
              !e.altKey &&
              !e.ctrlKey &&
              !e.metaKey
            ) {
              // Like a terminal: ↑ on the first line brings back older
              // requests, ↓ on the last line newer ones, then the draft.
              const el = e.currentTarget
              const older = e.key === 'ArrowUp'
              const edge = older
                ? !el.value.slice(0, el.selectionStart).includes('\n')
                : !el.value.slice(el.selectionEnd).includes('\n')
              if (!edge || (!older && !history.browsing())) return
              e.preventDefault()
              void history.recall(older ? 1 : -1, text).then((next) => {
                if (next === null) return
                setText(next)
                requestAnimationFrame(() =>
                  el.setSelectionRange(next.length, next.length),
                )
              })
            }
          }}
        />
        <ReferenceAutocomplete target={ref} />
        <AttachmentChips
          files={attachments.files}
          onRemove={attachments.remove}
          disabled={pending}
        />
        {/* The same bottom row as Chat's box. */}
        <InputGroupAddon
          align="block-end"
          // Closed, it keeps its place in the page (no height), so the
          // bottom bar's mic still finds the one in it (lib/mic.ts). It
          // folds open / shut (a 0fr ↔ 1fr row, so the height is exact).
          className={cn(
            'grid grid-cols-1 items-stretch p-0 transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none',
            open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex items-center gap-2 p-2 max-lg:[&_button]:size-10">
              {!text &&
                !pending &&
                !dictation.listening &&
                voice.state === 'idle' && (
                  <ShortcutKey
                    id="global.assistant"
                    className="max-lg:hidden"
                  />
                )}
              <DictateButton
                dictation={dictation}
                voice={voice}
                value={text}
                disabled={pending}
                size="icon-sm"
              />
              <AttachButton
                onFiles={(files) =>
                  void attachments.add(voice.takeAudio(files))
                }
                withAudio={voice.supported}
                disabled={pending}
              />
              <WebSearchToggle
                on={webSearch}
                onChange={setWebSearch}
                disabled={pending}
              />
              {pending && (
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Spinner />
                  {running.web ? 'Searching the web…' : 'Thinking…'}
                </span>
              )}
              {pending ? (
                <Hint label={'Stop: cancel this request (Esc)'}>
                  <InputGroupButton
                    variant="default"
                    size="icon-sm"
                    type="button"
                    aria-label="Stop"
                    onClick={cancel}
                  >
                    <SquareIcon className="fill-current" />
                  </InputGroupButton>
                </Hint>
              ) : (
                <Hint label={'Send (Enter)'}>
                  <InputGroupButton
                    variant="default"
                    size="icon-sm"
                    type="submit"
                    className="ml-auto"
                    disabled={!canSend}
                    aria-label="Send"
                  >
                    <ArrowUpIcon />
                  </InputGroupButton>
                </Hint>
              )}
            </div>
          </div>
        </InputGroupAddon>
      </InputGroup>
      <DropHint show={dragging} />
    </form>
  )
  return field
}

/** Whether the focus is inside, letting go a moment late: a tap on one of
 * the field's buttons may take the focus off the text first, and the row
 * must still be there when the tap lands. */
function useHeldFocus() {
  const [within, setWithin] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  /** Not focused after all (it went without a blur event). */
  const reset = useCallback(() => {
    window.clearTimeout(timer.current)
    setWithin(false)
  }, [])
  return {
    within,
    reset,
    props: {
      onFocus: () => {
        window.clearTimeout(timer.current)
        setWithin(true)
      },
      onBlur: () => {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setWithin(false), 250)
      },
    },
  }
}

/** "Deleted note “X”", "Changed task “Y” · renamed", at most 5 lines. */
function changeLines(changed: Array<ChangeSummary>) {
  const lines = changed.map(
    (c) =>
      `${c.op === 'delete' ? 'Deleted' : c.op === 'create' ? 'Added' : 'Changed'} ${c.target === 'folder' ? 'folder' : CHANGE_ITEM[c.app]} “${c.label}”${c.detail ? ` · ${c.detail}` : ''}${c.database ? ` · in ${c.database}` : ''}`,
  )
  return lines.length > 5
    ? [...lines.slice(0, 5), `…and ${lines.length - 5} more`].join('\n')
    : lines.join('\n')
}

const CHANGE_ITEM: Record<ChangeSummary['app'], string> = {
  bookmarks: 'bookmark',
  notes: 'note',
  tasks: 'task',
  contacts: 'contact',
  calendar: 'calendar strip',
  blocks: 'time block',
  finances: 'money entry',
  subscriptions: 'recurring',
  budgets: 'budget',
  savings: 'savings account',
  pending: 'due charge',
  months: 'month',
  categories: 'category',
}

const APP_LABEL = {
  bookmarks: 'Bookmarks',
  notes: 'Notes',
  tasks: 'Tasks',
  contacts: 'Contacts',
  passwords: 'Passwords',
}

/** What's read aloud for a voice message: the answer, else what was done. */
function spokenResult({
  answer,
  created,
  found,
  changed,
}: {
  answer?: string | null
  created: Array<AssistantItem>
  found: Array<AssistantFound>
  changed: Array<unknown>
}) {
  if (answer) return answer
  return [
    ...created.map((item) => `Added ${item.title}.`),
    ...found.map(({ query, match }) =>
      match ? `Opening ${match.label}.` : `Couldn't find ${query}.`,
    ),
    changed.length
      ? `${changed.length} change${changed.length === 1 ? '' : 's'} made.`
      : '',
  ].join('\n')
}

function itemTitle(item: AssistantItem) {
  const title =
    item.title.length > 60 ? `${item.title.slice(0, 60)}…` : item.title
  return `${item.app === 'tasks' ? 'Task' : 'Note'}: ${title}`
}

function itemDetail(item: AssistantItem) {
  const where = `${item.database ? `${item.database} › ` : ''}${item.app === 'tasks' ? 'Tasks' : 'Notes'} › ${item.folder ?? UNSORTED_FOLDER}`
  return item.app === 'tasks' && item.dueAt
    ? `Due ${format(item.dueAt, 'EEE d MMM HH:mm')} · ${where}`
    : where
}
