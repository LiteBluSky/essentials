import { isPhone } from '@/lib/explorer'
import { fold } from '@/lib/fold'
import { useUi } from '@/stores/ui'

// Find in the folder grid, like yazi's find: on desktop with the grid
// picked, typing in an app's search box doesn't filter into a tree, it
// marks the tiles of the folder shown whose name has every word
// (`data-find` on each tile: its name) and the first one is the current.
// Enter / ↓ (or Esc) leaves the box onto it; `n` / `N` go to the next /
// previous match (wrapping). The search stays — into subfolders too, whose
// first match is focused on the way in — until `q` clears it.
// Phones keep filtering into a tree (no n / N on a touch screen).

/** Is the search a find in the grid (not a filter)? Browser only. */
export function findActive(query: string) {
  return (
    query.trim() !== '' &&
    !isPhone() &&
    useUi.getState().folderLayout === 'grid'
  )
}

function shown(el: HTMLElement) {
  return el.offsetParent !== null
}

/** The tiles on screen whose name has every word of `query`, in order. */
export function findMatches(query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return [...document.querySelectorAll<HTMLElement>('[data-find]')].filter(
    (el) => {
      if (!shown(el)) return false
      const name = fold(el.dataset.find ?? '')
      return words.every((w) => name.includes(w))
    },
  )
}

/** Marks the matches (`data-find-match`), and the first as the current one
 * (`data-find-current`) while the search box has the keys. '' unmarks. */
export function markMatches(query: string) {
  const matches = new Set(query ? findMatches(query) : [])
  const typing =
    document.activeElement instanceof HTMLInputElement &&
    document.activeElement.type === 'search'
  let first = true
  for (const el of document.querySelectorAll<HTMLElement>('[data-find]')) {
    const match = matches.has(el)
    el.toggleAttribute('data-find-match', match)
    el.toggleAttribute('data-find-current', match && typing && first)
    if (match) first = false
  }
}

/** Focuses the next (1) / previous (-1) match from the focused tile, else
 * the first / last; false when nothing matches. */
export function stepMatch(query: string, dir: 1 | -1) {
  const matches = findMatches(query)
  if (!matches.length) return false
  const active = document.activeElement
  const at = matches.findIndex((el) => el === active)
  let next: HTMLElement | undefined
  if (at !== -1) {
    next = matches[(at + dir + matches.length) % matches.length]
  } else {
    // From anything else (a tile that doesn't match, nothing): the next
    // one after it in the page.
    const after = (el: HTMLElement) =>
      active instanceof Node &&
      !!(active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
    next =
      dir === 1
        ? (matches.find(after) ?? matches[0])
        : ([...matches].reverse().find((el) => !after(el)) ?? matches.at(-1))
  }
  next?.focus()
  return true
}

/** The first match on screen, to land on. */
export function firstMatch(query: string) {
  return findMatches(query).at(0)
}
