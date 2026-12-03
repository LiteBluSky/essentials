import { MicIcon } from 'lucide-react'
import { useRef } from 'react'

import { InputGroupButton } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import type { Dictation } from '@/hooks/use-dictation'
import type { VoiceMessage } from '@/hooks/use-voice-message'
import { clock } from '@/lib/voice'
import { cn } from '@/lib/utils'
import { Hint } from '@/components/hint'

/** A press at least this long (ms) is a hold: letting go stops. */
const HOLD_MS = 350

/**
 * The mic in Jarvis's boxes. With a transcriber set up (`voice.supported`)
 * it records a **voice message**: tap to start and tap again to send, or
 * hold it, speak and let go to send; it's turned into text and sent as the
 * user's message (Esc in the box drops it). Otherwise it dictates into
 * `value` with the browser's speech recognition (same gestures: a tap stops
 * after a pause, a hold until let go). The press doesn't take focus from
 * the field, so a phone keeps its keyboard. Not rendered when neither works.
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
  /** When this press started listening (null: it stopped it, or none). */
  const pressedAt = useRef<number | null>(null)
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

  const letGo = (e: React.PointerEvent) => {
    const at = pressedAt.current
    pressedAt.current = null
    if (at === null) return
    if (e.timeStamp - at >= HOLD_MS) dictation.finish()
    else dictation.release() // A tap: listen until a pause.
  }

  return (
    <Hint label={listening ? 'Stop dictating' : 'Dictate (or hold to speak)'}>
      <InputGroupButton
        type="button"
        size={size}
        className={cn(
          'touch-none select-none [-webkit-touch-callout:none]',
          className,
        )}
        variant={listening ? 'secondary' : 'ghost'}
        aria-label={listening ? 'Stop dictating' : 'Dictate (or hold to speak)'}
        aria-pressed={listening}
        disabled={disabled}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.preventDefault() // Keep the focus (and a phone's keyboard).
          if (listening) {
            pressedAt.current = null
            dictation.finish()
            return
          }
          pressedAt.current = e.timeStamp
          dictation.start(value, { hold: true })
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        // A long press would open the phone's context menu.
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // Pointer presses are handled above; this is Enter / Space.
          if (e.detail !== 0) return
          if (listening) dictation.finish()
          else dictation.start(value)
        }}
      >
        <MicIcon
          className={listening ? 'animate-pulse text-destructive' : ''}
        />
      </InputGroupButton>
    </Hint>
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
  /** When this press started recording (null: it stopped it, or none). */
  const pressedAt = useRef<number | null>(null)
  const { state, recording } = voice
  const busy = state === 'transcribing'
  const label = recording
    ? 'Send the voice message (Esc drops it)'
    : 'Record a voice message (or hold to speak)'

  const letGo = (e: React.PointerEvent) => {
    const at = pressedAt.current
    pressedAt.current = null
    // A hold sends on letting go; a tap keeps recording until the next tap.
    if (at !== null && e.timeStamp - at >= HOLD_MS) voice.finish()
  }

  return (
    <>
      <Hint label={busy ? undefined : label}>
        <InputGroupButton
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
              pressedAt.current = null
              voice.finish()
              return
            }
            pressedAt.current = e.timeStamp
            void voice.start()
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          // A long press would open the phone's context menu.
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // Pointer presses are handled above; this is Enter / Space.
            if (e.detail !== 0) return
            if (recording) voice.finish()
            else void voice.start()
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
    </>
  )
}
