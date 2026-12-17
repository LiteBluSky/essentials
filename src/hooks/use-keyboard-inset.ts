import { useEffect, useSyncExternalStore } from 'react'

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

/**
 * The same for CSS, set on <html> once for the whole app (AppShell in
 * __root.tsx): `data-keyboard` while the keyboard is up, `--keyboard` (what
 * it covers) and `--visible-top` (how far the phone panned the page). With
 * them styles.css keeps the dock, Chat and the toasts above the keyboard.
 */
export function useKeyboardVars() {
  useEffect(() => {
    const root = document.documentElement
    const update = () => {
      const covered = inset()
      root.toggleAttribute('data-keyboard', covered > 0)
      root.style.setProperty('--keyboard', `${covered}px`)
      root.style.setProperty(
        '--visible-top',
        `${Math.round(window.visualViewport?.offsetTop ?? 0)}px`,
      )
    }
    update()
    return subscribe(update)
  }, [])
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
