import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { useCallback, useEffect } from 'react'

import { APPS } from '@/lib/apps'
import { useVisibleApps } from '@/hooks/use-visible-apps'

// Steps to the previous / next app in the navbar (wrapping around), for the
// Alt+H / Alt+L shortcuts (and the phone swipe). The new app's page slides
// in like a Calendar month: the next one from the right, the previous one
// from the left.
export function useAppSwitch() {
  const navigate = useNavigate()
  const router = useRouter()
  const pathname = useLocation({ select: (l) => l.pathname })
  // Only the apps this profile shows (a hidden one's page, opened by its
  // URL, steps to its neighbour in `APPS`).
  const apps = useVisibleApps()

  return useCallback(
    (step: -1 | 1) => {
      let current = apps.findIndex((app) => pathname.startsWith(app.path))
      if (current === -1) {
        const at = APPS.findIndex((app) => pathname.startsWith(app.path))
        const after = apps.findIndex(
          (app) => APPS.findIndex((a) => a.path === app.path) > at,
        )
        current = (after === -1 ? apps.length : after) - (step === 1 ? 1 : 0)
      }
      const next = apps[(current + step + apps.length) % apps.length]
      // Once its page has rendered (not if the navigation went elsewhere).
      const unsubscribe = router.subscribe('onRendered', (e) => {
        unsubscribe()
        if (e.toLocation.pathname.startsWith(next.path)) slideIn(step)
      })
      void navigate({ to: next.path })
    },
    [navigate, router, pathname, apps],
  )
}

// Same distance, time and easing as the Calendar's month slide
// (`SLIDE_FROM` / `SLIDE_MS` in routes/calendar.tsx), sideways.
const SLIDE_FROM = 48
const SLIDE_MS = 220
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** Slides the new page in from the side it came from: everything in its
 * `<main>` but the header (the navbar and the app's buttons stay put, so
 * only the content moves; the footer stays too). Each part is moved with `left` (made
 * `relative`), not a transform, which would carry the fixed Jarvis field /
 * panel inside it along; parts that are already positioned out of the flow
 * are left alone. `<main>` clips the sideways overflow meanwhile: content
 * sticking out on the right must never widen the document, or a phone's
 * browser shifts the fixed Jarvis field (mounted outside `<main>`, in
 * __root.tsx) and it blinks. Not with reduced motion. */
function slideIn(step: -1 | 1) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const main = document.querySelector('main')
  if (!main) return
  const parts = [...main.children].filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      // The header and the footer (profile + version) stay put: only the
      // page's content moves.
      el.tagName !== 'HEADER' &&
      el.tagName !== 'FOOTER' &&
      ['static', 'relative'].includes(getComputedStyle(el).position),
  )
  if (!parts.length) return
  const { overflowX } = main.style
  main.style.overflowX = 'clip'
  let running = parts.length
  for (const el of parts) {
    const { position } = el.style
    el.style.position = 'relative'
    const animation = el.animate(
      [
        { left: `${step * SLIDE_FROM}px`, opacity: 0 },
        { left: '0px', opacity: 1 },
      ],
      { duration: SLIDE_MS, easing: EASING },
    )
    const done = () => {
      el.style.position = position
      if (--running === 0) main.style.overflowX = overflowX
    }
    animation.onfinish = done
    animation.oncancel = done
  }
}

/** Mounted once (__root.tsx): loads every app's route and data in the
 * background once the page is idle, so the first switch to any of them is
 * as instant as the next. */
export function useAppTransitions() {
  const router = useRouter()

  useEffect(() => {
    const preload = () => {
      for (const app of APPS) {
        void router.preloadRoute({ to: app.path }).catch(() => {})
      }
    }
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(preload, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(preload, 1500)
    return () => clearTimeout(id)
  }, [router])
}
