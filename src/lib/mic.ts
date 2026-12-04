import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PointerEvent } from 'react'

/** A press on a mic at least this long (ms) is a hold: letting go sends. */
export const HOLD_MS = 350

/** How far (px) a held mic press slides up to lock: hands free. */
export const LOCK_PX = 80

/** What letting go of a mic press does: `held` (pressed ≥ `HOLD_MS`)
 * stops and sends; a tap opens the full-screen overlay, still listening
 * (hands free), as does sliding a held press up `LOCK_PX` (locked). */
export type MicRelease = (held: boolean) => void

/**
 * The Jarvis mics on the page (`DictateButton`), so the phones' bottom bar
 * (`PhoneNav`) can start the one on screen: the phone field's, or Chat's
 * box on Chat. Each registers its button, what a tap does (start
 * listening / recording with the full-screen overlay) and what a press
 * does (start, no overlay yet; null when it can't).
 */
interface Mic {
  el: () => HTMLElement | null
  tap: () => void
  press: () => MicRelease | null
}

const mics = new Set<Mic>()
const listeners = new Set<() => void>()
const changed = () => {
  for (const listener of listeners) listener()
}

/** Adds a mic; returns its removal. */
export function registerMic(mic: Mic) {
  mics.add(mic)
  changed()
  return () => {
    mics.delete(mic)
    changed()
  }
}

/** The mic that's on screen (CSS shows one Jarvis at a time). */
function micOnScreen() {
  for (const mic of mics) {
    const el = mic.el()
    if (el && el.getClientRects().length > 0) return mic
  }
  return null
}

/** Taps the mic that's on screen; false when none is. */
export function tapMic() {
  const mic = micOnScreen()
  mic?.tap()
  return mic !== null
}

/** Presses the mic that's on screen (it starts listening); its release,
 * null when it couldn't start, false when no mic is on screen. */
export function pressMic(): MicRelease | null | false {
  const mic = micOnScreen()
  return mic ? mic.press() : false
}

/** A held mic press, for its lock hint: the button's box and how far
 * the press has slid up (0 to `LOCK_PX`). */
export interface MicHold {
  rect: DOMRect
  lift: number
}

/**
 * A mic button's press, like WhatsApp: `begin` with the press's release
 * (or null: nothing started); `move` follows it, and sliding up `LOCK_PX`
 * locks it (hands free, the press's `release(false)`); `letGo` on pointer
 * up / cancel sends a hold or opens hands free on a tap. `held` is set
 * once the press is a hold (for `MicLockHint`).
 */
export function useMicPress() {
  const pressed = useRef<{
    at: number
    y: number
    release: MicRelease
  } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const [held, setHeld] = useState<MicHold | null>(null)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** Forgets the press; returns it. */
  const end = () => {
    const press = pressed.current
    pressed.current = null
    window.clearTimeout(timer.current)
    setHeld(null)
    return press
  }

  return {
    held,
    begin(e: PointerEvent<HTMLElement>, release: MicRelease | null) {
      end()
      if (!release) return
      const el = e.currentTarget
      // Its moves and its release come here even off the button (a touch
      // is captured already).
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // Not a pointer that can be captured: it still sends / taps.
      }
      pressed.current = { at: e.timeStamp, y: e.clientY, release }
      timer.current = window.setTimeout(() => {
        if (pressed.current) {
          setHeld({ rect: el.getBoundingClientRect(), lift: 0 })
        }
      }, HOLD_MS)
    },
    move(e: PointerEvent) {
      const press = pressed.current
      if (!press) return
      const lift = Math.max(0, press.y - e.clientY)
      if (lift >= LOCK_PX) end()?.release(false)
      else setHeld((hold) => hold && { ...hold, lift })
    },
    letGo(e: PointerEvent) {
      const press = end()
      press?.release(e.timeStamp - press.at >= HOLD_MS)
    },
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether any mic is there (Jarvis on and the browser can listen). */
export function useMicAvailable() {
  return useSyncExternalStore(
    subscribe,
    () => mics.size > 0,
    () => false,
  )
}
