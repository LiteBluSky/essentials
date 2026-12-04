import { ChevronUpIcon, LockIcon, MicIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import { InputGroupButton } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import type { Dictation } from '@/hooks/use-dictation'
import type { VoiceMessage } from '@/hooks/use-voice-message'
import { LOCK_PX, registerMic, useMicPress } from '@/lib/mic'
import type { MicHold, MicRelease } from '@/lib/mic'
import { clock } from '@/lib/voice'
import { cn } from '@/lib/utils'
import { Hint } from '@/components/hint'

/**
 * Whether the overlay is up: from `setOpen(true)` until `active` has been
 * on and gone off again (it finished), or it's closed by hand.
 */
function useOverlay(active: boolean) {
  const [open, setOpen] = useState(false)
  const wasActive = useRef(false)
  useEffect(() => {
    if (active) wasActive.current = true
    else if (wasActive.current) {
      wasActive.current = false
      setOpen(false)
    }
  }, [active])
  return [open, setOpen] as const
}

/** Puts this mic in the registry (`lib/mic.ts`) while `enabled`, so the
 * phones' bottom bar can tap it (`tap`: start, with the overlay) or press
 * and hold it (`press`: start; its release sends or opens the overlay). */
function useRegisterMic(
  enabled: boolean,
  actions: { tap: () => void; press: () => MicRelease | null },
) {
  const button = useRef<HTMLButtonElement>(null)
  const latest = useRef(actions)
  latest.current = actions
  useEffect(() => {
    if (!enabled) return
    return registerMic({
      el: () => button.current,
      tap: () => latest.current.tap(),
      press: () => latest.current.press(),
    })
  }, [enabled])
  return button
}

/**
 * The mic in Jarvis's boxes. With a transcriber set up (`voice.supported`)
 * it records a **voice message**: a tap opens the full-screen `MicOverlay`
 * (a big mic in the middle: tap it, or Enter, to send; a tap anywhere
 * else or Esc cancels it all), or hold the mic, speak and let go to send; it's turned into text and
 * sent as the user's message. Otherwise it dictates into `value` with the
 * browser's speech recognition (same gestures: a tap opens the overlay and
 * listens, pauses too, until its mic is tapped; a hold until let go). The
 * press doesn't take focus from the field, so a phone keeps its keyboard.
 * Not rendered when neither works.
 */
export function DictateButton({
  dictation,
  voice,
  value,
  disabled,
  size = 'icon-xs',
  className,
}: {
  dictation: Dictation
  voice?: VoiceMessage
  value: string
  disabled?: boolean
  size?: 'icon-xs' | 'icon-sm'
  className?: string
}) {
  const hold = useMicPress()
  const [overlay, setOverlay] = useOverlay(dictation.listening)
  /** Starts listening (held: pauses don't end it); letting go of a hold
   * stops, a tap opens the overlay, listening on until its mic is tapped. */
  const press = (): MicRelease | null => {
    if (disabled || dictation.listening) return null
    if (!dictation.start(value, { hold: true })) return null
    return (held) => {
      if (held) dictation.finish()
      else setOverlay(true)
    }
  }
  const button = useRegisterMic(!voice?.supported && dictation.supported, {
    tap: () => {
      if (disabled || dictation.listening) return
      if (dictation.start(value, { hold: true })) setOverlay(true)
    },
    press,
  })
  if (voice?.supported) {
    return (
      <VoiceButton
        voice={voice}
        disabled={disabled}
        size={size}
        className={className}
      />
    )
  }
  if (!dictation.supported) return null
  const { listening } = dictation

  return (
    <>
      <Hint label={listening ? 'Stop dictating' : 'Dictate (or hold to speak)'}>
        <InputGroupButton
          ref={button}
          type="button"
          size={size}
          className={cn(
            'touch-none select-none [-webkit-touch-callout:none]',
            className,
          )}
          variant={listening ? 'secondary' : 'ghost'}
          aria-label={
            listening ? 'Stop dictating' : 'Dictate (or hold to speak)'
          }
          aria-pressed={listening}
          disabled={disabled}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault() // Keep the focus (and a phone's keyboard).
            if (listening) {
              hold.begin(e, null)
              dictation.finish()
              return
            }
            hold.begin(e, press())
          }}
          onPointerMove={hold.move}
          onPointerUp={hold.letGo}
          onPointerCancel={hold.letGo}
          // A long press would open the phone's context menu.
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // Pointer presses are handled above; this is Enter / Space.
            if (e.detail !== 0) return
            if (listening) dictation.finish()
            else if (dictation.start(value, { hold: true })) setOverlay(true)
          }}
        >
          <MicIcon
            className={listening ? 'animate-pulse text-destructive' : ''}
          />
        </InputGroupButton>
      </Hint>
      <MicLockHint hold={hold.held} />
      {overlay && (
        <MicOverlay
          label="Dictating"
          listening={listening}
          stopLabel="Stop dictating"
          onStop={dictation.finish}
          onCancel={() => {
            dictation.cancel()
            setOverlay(false)
          }}
        />
      )}
    </>
  )
}

function VoiceButton({
  voice,
  disabled,
  size,
  className,
}: {
  voice: VoiceMessage
  disabled?: boolean
  size: 'icon-xs' | 'icon-sm'
  className?: string
}) {
  const hold = useMicPress()
  const { state, recording } = voice
  const busy = state === 'transcribing'
  const [overlay, setOverlay] = useOverlay(state !== 'idle')
  const label = recording
    ? 'Send the voice message (Esc drops it)'
    : 'Record a voice message (or hold to speak)'

  const openOverlay = (started: Promise<boolean> | null) => {
    setOverlay(true)
    void started?.then((ok) => {
      if (!ok) setOverlay(false)
    })
  }
  /** Starts recording. Letting go of a hold sends it (or drops it if the
   * mic wasn't recording yet, e.g. still asking for permission); a tap
   * opens the overlay and keeps recording until its mic is tapped. */
  const press = (): MicRelease | null => {
    if (disabled || state !== 'idle') return null
    const started = voice.start()
    let ready: boolean | null = null
    void started.then((ok) => {
      ready = ok
    })
    return (held) => {
      if (!held) openOverlay(started)
      else if (ready === null) voice.cancel()
      else if (ready) voice.finish()
    }
  }
  const button = useRegisterMic(true, {
    tap: () => {
      if (!disabled && state === 'idle') openOverlay(voice.start())
    },
    press,
  })

  return (
    <>
      <Hint label={busy ? undefined : label}>
        <InputGroupButton
          ref={button}
          type="button"
          size={size}
          className={cn(
            'touch-none select-none [-webkit-touch-callout:none]',
            className,
          )}
          variant={recording ? 'secondary' : 'ghost'}
          aria-label={busy ? 'Transcribing' : label}
          aria-pressed={recording}
          disabled={disabled || busy}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault() // Keep the focus (and a phone's keyboard).
            if (recording) {
              hold.begin(e, null)
              voice.finish()
              return
            }
            hold.begin(e, press())
          }}
          onPointerMove={hold.move}
          onPointerUp={hold.letGo}
          onPointerCancel={hold.letGo}
          // A long press would open the phone's context menu.
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // Pointer presses are handled above; this is Enter / Space.
            if (e.detail !== 0) return
            if (recording) voice.finish()
            else openOverlay(voice.start())
          }}
        >
          {busy ? (
            <Spinner />
          ) : (
            <MicIcon
              className={recording ? 'animate-pulse text-destructive' : ''}
            />
          )}
        </InputGroupButton>
      </Hint>
      {recording && (
        <span
          className="text-xs text-muted-foreground tabular-nums"
          aria-live="off"
        >
          {clock(voice.seconds)}
        </span>
      )}
      {busy && (
        <span className="text-xs text-muted-foreground">Transcribing…</span>
      )}
      <MicLockHint hold={hold.held} />
      {overlay && (
        <MicOverlay
          label="Voice message"
          listening={recording}
          busy={busy}
          stopLabel="Send the voice message"
          onStop={voice.finish}
          onCancel={() => {
            voice.cancel()
            setOverlay(false)
          }}
        />
      )}
    </>
  )
}

/**
 * Over a held mic (`useMicPress`), like WhatsApp: a pill with a lock and
 * an arrow up, the lock filling in as the press slides up towards it;
 * there it locks (hands free: the overlay). Nothing when not held.
 */
export function MicLockHint({ hold }: { hold: MicHold | null }) {
  if (!hold) return null
  const { rect, lift } = hold
  const progress = Math.min(1, lift / LOCK_PX)
  return createPortal(
    <div
      role="status"
      data-no-swipe
      className="pointer-events-none fixed z-50 flex -translate-x-1/2 animate-in flex-col items-center gap-1 rounded-full border bg-popover px-1.5 py-2 text-popover-foreground shadow-md duration-150 fade-in-0 slide-in-from-bottom-2"
      style={{
        left: rect.left + rect.width / 2,
        bottom: window.innerHeight - rect.top + 12,
      }}
    >
      <span className="sr-only">Slide up to lock</span>
      <span
        aria-hidden
        className={cn(
          'flex size-7 items-center justify-center rounded-full transition-colors',
          progress > 0.6 && 'bg-primary text-primary-foreground',
        )}
        style={{ transform: `scale(${1 + progress * 0.25})` }}
      >
        <LockIcon className="size-4" />
      </span>
      <ChevronUpIcon
        aria-hidden
        className="size-4 animate-bounce text-muted-foreground"
        style={{ opacity: 1 - progress }}
      />
    </div>,
    document.body,
  )
}

/**
 * Covers the whole screen while the mic listens after a tap: a big round
 * mic in the middle over the page, blurred, and under it a bubble with
 * a pulsing dot and the time it's been listening. The mic (or Enter) stops it (`onStop`:
 * sends the voice message / keeps the dictated words). A tap anywhere else
 * (Cancel included) or Esc cancels it all (`onCancel`: the recording and
 * its transcription are dropped, dictated words taken out again). Its
 * presses don't take focus from the field. `role="dialog"`, so the app
 * keys and the swipe wait.
 */
function MicOverlay({
  label,
  listening,
  busy = false,
  stopLabel,
  onStop,
  onCancel,
}: {
  label: string
  /** Listening / recording now (not starting, not transcribing). */
  listening: boolean
  busy?: boolean
  stopLabel: string
  onStop: () => void
  onCancel: () => void
}) {
  const mic = useRef<HTMLDivElement>(null)
  /** Seconds since it started listening. */
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!listening) return
    const began = Date.now()
    setElapsed(0)
    const timer = window.setInterval(
      () => setElapsed((Date.now() - began) / 1000),
      250,
    )
    return () => window.clearInterval(timer)
  }, [listening])
  const actions = useRef({ onStop, onCancel, busy })
  actions.current = { onStop, onCancel, busy }

  useEffect(() => {
    // Capture on `document`: before the field's own Enter / Esc and the
    // Esc that dismisses the toasts.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      const { onStop: stop, onCancel: cancel, busy: waiting } = actions.current
      if (e.key === 'Escape') cancel()
      else if (!waiting) stop()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])

  // Keep the focus in the field (and a phone's keyboard).
  const keepFocus = (e: React.PointerEvent) => e.preventDefault()
  /** A press began on the overlay. A tap on a mic opens it as the finger
   * lifts, and a phone sends that tap's click after, onto the overlay:
   * only a click pressed here (or from the keyboard) counts. */
  const pressedHere = useRef(false)
  const ours = (e: React.MouseEvent) => {
    const here = pressedHere.current || e.detail === 0
    pressedHere.current = false
    return here
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-no-swipe
      // The page blurred under it (like a dialog's backdrop), nothing else.
      className="fixed inset-0 z-50 flex animate-in flex-col items-center justify-center gap-6 p-6 duration-150 fade-in-0 select-none supports-backdrop-filter:backdrop-blur-xs"
      onPointerDown={(e) => {
        pressedHere.current = true
        keepFocus(e)
      }}
      onContextMenu={(e) => e.preventDefault()}
      // Anywhere but the mic (the Cancel button too) cancels; the mic
      // sends / stops.
      onClick={(e) => {
        if (!ours(e)) return
        if (!mic.current?.contains(e.target as Node)) onCancel()
        else if (!busy) onStop()
      }}
    >
      <div ref={mic} className="relative">
        {!busy && (
          <span
            aria-hidden
            className="absolute inset-0 animate-ping rounded-full bg-primary/20"
          />
        )}
        <Button
          type="button"
          aria-label={stopLabel}
          disabled={busy}
          className="relative size-32 rounded-full shadow-lg"
          // Its click goes through the overlay's (above).
          onPointerDown={keepFocus}
        >
          {busy ? (
            <Spinner className="size-10" />
          ) : (
            <MicIcon className="size-12" />
          )}
        </Button>
      </div>
      {/* Under the mic while it listens: a pulsing dot and the time (the
          page behind is only blurred, so it gets a bubble of its own). */}
      {listening && (
        <Bubble variant="outline" className="shadow-sm">
          <BubbleContent className="flex items-center gap-2 tabular-nums">
            <span
              aria-hidden
              className="size-2 animate-pulse rounded-full bg-destructive"
            />
            <span className="sr-only">Listening</span>
            {clock(elapsed)}
          </BubbleContent>
        </Bubble>
      )}
      {/* Cancels through the overlay's click, like a tap anywhere. */}
      <Button type="button" variant="outline" onPointerDown={keepFocus}>
        Cancel
      </Button>
    </div>,
    document.body,
  )
}
