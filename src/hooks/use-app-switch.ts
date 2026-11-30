import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { animate } from 'motion'
import { useCallback, useEffect } from 'react'

import { APPS } from '@/lib/apps'

// Switching apps feels like moving within one app, not loading pages:
// every change of app (the navbar, Alt+H / Alt+L, the swipe, `f`, a link
// from Jarvis or the search) slides the new app's content in from the side
// it sits on in the navbar, while the header stays put; and every app is
// preloaded once the page is idle, so a switch never waits on the server.

/** The app a path belongs to (its index in `APPS`), or -1. */
function appIndex(pathname: string) {
  return APPS.findIndex((app) => pathname.startsWith(app.path))
}

/** A step asked for with Alt+H / Alt+L / the swipe: it wraps around, so
 * its direction isn't the navbar's order (last → first is still "next"). */
let requestedStep: -1 | 1 | null = null

// Steps to the previous / next app in the navbar (wrapping around).
export function useAppSwitch() {
  const navigate = useNavigate()
  const pathname = useLocation({ select: (l) => l.pathname })

  return useCallback(
    (step: -1 | 1) => {
      const current = appIndex(pathname)
      const next = APPS[(current + step + APPS.length) % APPS.length]
      requestedStep = step
      void navigate({ to: next.path })
    },
    [navigate, pathname],
  )
}

/** Mounted once (__root.tsx): the slide on every app change, and the
 * preloading. */
export function useAppTransitions() {
  const router = useRouter()

  useEffect(
    () =>
      router.subscribe('onRendered', (e) => {
        const step = requestedStep
        requestedStep = null
        const from = appIndex(e.fromLocation?.pathname ?? '')
        const to = appIndex(e.toLocation.pathname)
        if (from === -1 || to === -1 || from === to) return
        slideIn(step ?? (to > from ? 1 : -1))
      }),
    [router],
  )

  // Load every app's route and data in the background once the page is
  // idle: the first switch to any of them is then as instant as the next.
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

// Same distance, time and easing as the Calendar's month slide
// (`SLIDE_FROM` / `SLIDE_MS` in routes/calendar.tsx), sideways.
const SLIDE_FROM = 48
const SLIDE_S = 0.22
const EASING = [0.2, 0.8, 0.2, 1] as const

/** Slides the new page in from the side it came from: everything in its
 * `<main>` but the header (the navbar and the app's buttons stay put, so
 * only the content moves). Each part is moved with `left` (made
 * `relative`), not a transform, which would carry the fixed Jarvis field
 * inside it along; parts that are already positioned out of the flow are
 * left alone. The page is clipped sideways meanwhile so it doesn't flash a
 * scrollbar. Not with reduced motion. */
function slideIn(step: -1 | 1) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const main = document.querySelector('main')
  if (!main) return
  const parts = [...main.children].filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.tagName !== 'HEADER' &&
      ['static', 'relative'].includes(getComputedStyle(el).position),
  )
  if (!parts.length) return
  const root = document.documentElement
  root.style.overflowX = 'clip'
  const positions = parts.map((el) => el.style.position)
  for (const el of parts) el.style.position = 'relative'
  const done = () => {
    parts.forEach((el, i) => {
      el.style.position = positions[i]
      el.style.left = ''
      el.style.opacity = ''
    })
    root.style.overflowX = ''
  }
  animate(
    parts,
    { left: [`${step * SLIDE_FROM}px`, '0px'], opacity: [0, 1] },
    { duration: SLIDE_S, ease: EASING },
  ).then(done, done)
}
