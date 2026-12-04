import { useRef, useSyncExternalStore } from 'react'
import type { PointerEvent } from 'react'

/** A press on a mic at least this long (ms) is a hold: letting go sends. */
export const HOLD_MS = 350

/** What letting go of a mic press does: `held` (pressed ≥ `HOLD_MS`)
 * stops and sends; a tap opens the full-screen overlay, still listening. */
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

/**
 * A mic button's press and release: `begin` with the press's release (or
 * null: nothing started), `letGo` on pointer up / cancel tells it whether
 * the press was a hold.
 */
export function useMicPress() {
  const pressed = useRef<{ at: number; release: MicRelease } | null>(null)
  return {
    begin(e: PointerEvent, release: MicRelease | null) {
      pressed.current = release ? { at: e.timeStamp, release } : null
    },
    letGo(e: PointerEvent) {
      const press = pressed.current
      pressed.current = null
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
