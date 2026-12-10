import { useEffect } from 'react'

import { gridColumns, gridStep } from '@/lib/grid-nav'
import { shortcutKey } from '@/lib/shortcuts'

// hjkl (and gg / G) wherever the arrows move something, so the whole app
// can be used the vim way, not just the trees. Mounted once in __root.tsx.
// The keys are the `nav.*` shortcuts (changeable like any other); never
// while typing in a field, nor with Ctrl / Alt / ⌘.
//
// Where focus is, first match wins:
// 1. A menu, select list, tab strip or toggle group (Base UI widgets that
//    only know the arrows): the key is sent on as ←↓↑→ / Home / End (so
//    `l` opens a submenu, `h` closes it), and kept from their
//    type-to-jump.
// 2. A list or grid marked `data-nav="list"` / `data-nav="grid"` (its
//    focusable items `data-nav-item`): the folder grid, the quick lists,
//    Finances' lists, the bin… j / k step (a grid: hjkl by column), gg / G
//    first / last. Past a list's end the key goes on (into the tree below).
// 3. A button in a button group, a dialog's footer or a list's row
//    (`data-nav-row`): h / l move between its buttons.
// 4. Otherwise, inside a dialog, once nobody else took the key: j / k
//    scroll it, gg / G to its top / bottom.

const ARROW: Record<string, string> = {
  j: 'ArrowDown',
  k: 'ArrowUp',
  h: 'ArrowLeft',
  l: 'ArrowRight',
  gg: 'Home',
  G: 'End',
}

const WIDGET =
  '[role="menu"], [role="listbox"], [role="tablist"], [role="radiogroup"], [data-slot="toggle-group"]'
const ROW =
  '[data-nav-row], [data-slot="button-group"], [data-slot="dialog-footer"], [data-slot="alert-dialog-footer"]'
const DIALOG =
  '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="alert-dialog-content"]'
const GG_TIMEOUT_MS = 500
const SCROLL_STEP = 60

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    !!target.closest('input, textarea, select, [contenteditable="true"]')
  )
}

/** The nav key pressed (`j`, `k`, `h`, `l`, `g`, `G`), or null. */
function navKey(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return null
  const key = shortcutKey(e, ['nav'])
  return key && ['j', 'k', 'h', 'l', 'g', 'G'].includes(key) ? key : null
}

const shown = (el: HTMLElement) => el.offsetParent !== null

/** The arrows sent on (1.): for the widget only, not the page's own keys
 * further up (Chat's, Calendar's), so they're stopped once React (on the
 * document) has had them. */
const sent = new WeakSet<Event>()

export function VimKeys() {
  useEffect(() => {
    let lastG = 0
    /** `g` pressed once: the second makes gg. */
    const motion = (key: string) => {
      if (key !== 'g') return key
      const now = Date.now()
      if (now - lastG < GG_TIMEOUT_MS) {
        lastG = 0
        return 'gg'
      }
      lastG = now
      return 'g'
    }
    const take = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }

    // 1-3, before anyone else (the trees, the pages) hears the key.
    const onCapture = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const key = navKey(e)
      if (key === null) return
      const active = document.activeElement
      if (!(active instanceof HTMLElement)) return

      // 0. Nothing focused, a folder grid on screen: into its first tile.
      if (active === document.body && !document.querySelector(DIALOG)) {
        const grid = [
          ...document.querySelectorAll<HTMLElement>('[data-nav="grid"]'),
        ].find(shown)
        const first = grid
          ? [...grid.querySelectorAll<HTMLElement>('[data-nav-item]')].find(
              shown,
            )
          : undefined
        if (first) {
          take(e)
          if (key !== 'g') first.focus()
          return
        }
      }

      const widget = active.closest<HTMLElement>(WIDGET)
      if (widget) {
        take(e)
        const move = motion(key)
        if (move === 'g') return // Waiting for the second g.
        const arrow = new KeyboardEvent('keydown', {
          key: ARROW[move],
          code: ARROW[move],
          bubbles: true,
          cancelable: true,
        })
        sent.add(arrow)
        active.dispatchEvent(arrow)
        return
      }

      const list = active.closest<HTMLElement>('[data-nav]')
      // In a list (not a grid), h / l stay within the row (3.).
      const sideways = key === 'h' || key === 'l'
      if (list && !(sideways && list.dataset.nav !== 'grid')) {
        const items = [
          ...list.querySelectorAll<HTMLElement>('[data-nav-item]'),
        ].filter(shown)
        // A row with several buttons counts as its `data-nav-item` one.
        const current =
          active
            .closest('[data-nav-row]')
            ?.querySelector<HTMLElement>('[data-nav-item]') ??
          active.closest<HTMLElement>('[data-nav-item]') ??
          active
        const at = items.indexOf(current)
        if (at === -1 || !items.length) return
        const move = motion(key)
        if (move === 'g') {
          take(e)
          return
        }
        let to: number | null = null
        if (move === 'gg') to = 0
        else if (move === 'G') to = items.length - 1
        else if (list.dataset.nav === 'grid') {
          to = gridStep(move, at, items.length, gridColumns(list))
          // Below the last row: on to what follows (Tasks' cards).
          if (to === null && move === 'j') return
        } else if (move === 'j') {
          // Past the end: the key goes on (e.g. into the tree below).
          if (at === items.length - 1) return
          to = at + 1
        } else if (move === 'k') {
          if (at === 0) return
          to = at - 1
        }
        take(e)
        if (to !== null) items[to].focus()
        return
      }

      const row = active.closest<HTMLElement>(ROW)
      if (row && (key === 'h' || key === 'l')) {
        const buttons = [
          ...row.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href]',
          ),
        ].filter(shown)
        const at = buttons.indexOf(active)
        if (at === -1) return
        take(e)
        buttons[at + (key === 'l' ? 1 : -1)]?.focus()
      }
    }

    // 4. After the dialog's own keys (the note's j / k, a list's…).
    const onBubble = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const key = navKey(e)
      if (key === null || key === 'h' || key === 'l') return
      const dialogs = document.querySelectorAll<HTMLElement>(DIALOG)
      const dialog = dialogs[dialogs.length - 1] as HTMLElement | undefined
      if (!dialog) return
      const box = scroller(dialog)
      if (!box) return
      e.preventDefault()
      const move = motion(key)
      if (move === 'g') return
      if (move === 'j') box.scrollBy({ top: SCROLL_STEP })
      else if (move === 'k') box.scrollBy({ top: -SCROLL_STEP })
      else box.scrollTo({ top: move === 'gg' ? 0 : box.scrollHeight })
    }

    const stopSent = (e: KeyboardEvent) => {
      if (sent.has(e)) e.stopPropagation()
    }

    window.addEventListener('keydown', onCapture, true)
    window.addEventListener('keydown', onBubble)
    document.addEventListener('keydown', stopSent)
    return () => {
      window.removeEventListener('keydown', onCapture, true)
      window.removeEventListener('keydown', onBubble)
      document.removeEventListener('keydown', stopSent)
    }
  }, [])
  return null
}

/** What scrolls in a dialog: the dialog itself, else the first part of it
 * that does (the note's text, a list). */
function scroller(dialog: HTMLElement) {
  const scrolls = (el: HTMLElement) =>
    el.scrollHeight > el.clientHeight + 1 &&
    /auto|scroll/.test(getComputedStyle(el).overflowY)
  if (scrolls(dialog)) return dialog
  return [...dialog.querySelectorAll<HTMLElement>('*')].find(scrolls) ?? null
}
