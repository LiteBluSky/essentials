/**
 * Drops the click the browser makes up when the finger now on `pressed`
 * lifts. Call it when opening a menu or dialog from a touch (a hold, or a
 * tap's `pointerup`): that click comes after it opened, counts as a press
 * outside, and would close it at once.
 *
 * `pressed` is the touch's own target, not the window: a re-render may take
 * it off the page meanwhile, and then its `touchend` no longer bubbles.
 */
export function dropTouchClick(pressed: EventTarget) {
  const stop = () => {
    pressed.removeEventListener('touchend', onEnd)
    pressed.removeEventListener('touchcancel', stop)
  }
  const onEnd = (e: Event) => {
    if (e.cancelable) e.preventDefault()
    stop()
  }
  pressed.addEventListener('touchend', onEnd, { passive: false })
  pressed.addEventListener('touchcancel', stop)
}
