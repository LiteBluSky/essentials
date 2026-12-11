import { useEffect, useRef } from 'react'
import type { MouseEvent, TouchEvent } from 'react'

/** How long a finger holds a row still before it's grabbed. */
export const HOLD_MS = 400
/** How far (px) a finger may wander and still be holding still. */
export const HOLD_SLOP = 10

// Set from a grab until its finger lifts, so the app swipe
// (`swipe-apps.tsx`) doesn't take a sideways drag for a swipe.
let grabbed = false
export const isHoldDragging = () => grabbed
/** For other touch drags (the Calendar's day planner) to hold off the
 * app swipe the same way. */
export function setHoldDragging(on: boolean) {
  grabbed = on
}

type BaseUIEvent = { preventBaseUIHandler?: () => void }

/**
 * Touch screens' drag and drop for a tree row: holding it `HOLD_MS` without
 * moving grabs it (a short vibration; `onGrab` starts the drag at that
 * point), then the finger drags it. Moving before that scrolls as usual.
 * Spread the returned props on the row (the `RowContextMenu`'s render
 * element): they run before Base UI's own long press, which they replace,
 * and keep the browser's long-press `contextmenu` from opening the menu
 * mid-drag. Whoever ends the drag opens the menu (`openRowMenu`) when the
 * finger let go without moving.
 */
export function useHoldToDrag(
  enabled: boolean,
  onGrab: (x: number, y: number, row: HTMLElement) => void,
) {
  const hold = useRef<{
    x: number
    y: number
    timer: number
    grabbed: boolean
  } | null>(null)

  const cancel = () => {
    if (hold.current) window.clearTimeout(hold.current.timer)
    hold.current = null
  }
  useEffect(() => cancel, [])

  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      cancel()
      if (!enabled || e.touches.length !== 1) return
      ;(e as BaseUIEvent).preventBaseUIHandler?.()
      const { clientX: x, clientY: y } = e.touches[0]
      const row = e.currentTarget
      hold.current = {
        x,
        y,
        grabbed: false,
        timer: window.setTimeout(() => {
          if (!hold.current) return
          hold.current.grabbed = true
          grabbed = true
          if ('vibrate' in navigator) navigator.vibrate(10) // Not on iOS.
          onGrab(x, y, row)
        }, HOLD_MS),
      }
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      const h = hold.current
      if (!h || h.grabbed) return
      ;(e as BaseUIEvent).preventBaseUIHandler?.()
      const t = e.touches[0]
      if (
        e.touches.length !== 1 ||
        Math.abs(t.clientX - h.x) > HOLD_SLOP ||
        Math.abs(t.clientY - h.y) > HOLD_SLOP
      ) {
        cancel() // Scrolling (or a pinch), not holding.
      }
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      if (hold.current?.grabbed) {
        // No click on the row after a grab.
        if (e.cancelable) e.preventDefault()
      }
      grabbed = false
      cancel()
    },
    onTouchCancel: () => {
      grabbed = false
      cancel()
    },
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      // The browser's own long press while holding: ignored (the menu opens
      // on letting go instead). Right clicks and `openRowMenu` go through.
      if (hold.current && e.nativeEvent.isTrusted) {
        e.preventDefault()
        ;(e as BaseUIEvent).preventBaseUIHandler?.()
      }
    },
  }
}

/** Opens a row's right click / long-press menu at a point, as a let go
 * without dragging does after a hold. */
export function openRowMenu(row: HTMLElement, x: number, y: number) {
  row.dispatchEvent(
    new window.MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  )
}
