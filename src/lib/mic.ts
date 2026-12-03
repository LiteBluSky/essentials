import { useSyncExternalStore } from 'react'

/**
 * The Jarvis mics on the page (`DictateButton`), so the phones' bottom bar
 * (`PhoneNav`) can start the one on screen: the phone field's, or Chat's
 * box on Chat. Each registers its button and what a tap does (start
 * listening / recording with the full-screen overlay).
 */
interface Mic {
  el: () => HTMLElement | null
  tap: () => void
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

/** Taps the mic that's on screen (CSS shows one Jarvis at a time); false
 * when none is. */
export function tapMic() {
  for (const mic of mics) {
    const el = mic.el()
    if (el && el.getClientRects().length > 0) {
      mic.tap()
      return true
    }
  }
  return false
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
