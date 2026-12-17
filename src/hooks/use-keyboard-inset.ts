import { useSyncExternalStore } from 'react'

// How much of the bottom of the screen the phone's on-screen keyboard
// covers (0 without one), from the visual viewport: by default a phone's
// keyboard only shrinks that, so anything fixed to the bottom (a drawer)
// would sit behind it.

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport
  if (!viewport) return () => {}
  viewport.addEventListener('resize', onChange)
  viewport.addEventListener('scroll', onChange)
  return () => {
    viewport.removeEventListener('resize', onChange)
    viewport.removeEventListener('scroll', onChange)
  }
}

function inset() {
  const viewport = window.visualViewport
  if (!viewport) return 0
  const covered = window.innerHeight - viewport.height - viewport.offsetTop
  // A few px of browser chrome moving isn't a keyboard.
  return covered > 40 ? Math.round(covered) : 0
}

/** Pixels the on-screen keyboard covers at the bottom; 0 on the server. */
export function useKeyboardInset() {
  return useSyncExternalStore(subscribe, inset, () => 0)
}

/** How far the visible part of the page starts below the top: a phone may
 * pan it to show a field while its keyboard is up. */
export function useVisibleTop() {
  return useSyncExternalStore(
    subscribe,
    () => Math.round(window.visualViewport?.offsetTop ?? 0),
    () => 0,
  )
}
