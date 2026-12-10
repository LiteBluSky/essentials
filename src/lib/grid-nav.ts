// Moving through a CSS grid of cards / tiles with hjkl (or the arrows):
// the Tasks list's cards, the folder grid, anything marked `data-nav="grid"`
// (components/vim-keys.tsx).

/** How many cards a row of the grid holds (its CSS columns). */
export function gridColumns(grid: Element) {
  return Math.max(
    1,
    getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean)
      .length,
  )
}

/** In the grid, where hjkl / the arrows go from card `index` (of `count`):
 * a row down / up in the same column (down onto the last card when the
 * row below is shorter), or the card before / after. Null: stay. */
export function gridStep(
  key: string,
  index: number,
  count: number,
  columns: number,
) {
  const row = (i: number) => Math.floor(i / columns)
  switch (key) {
    case 'j':
    case 'ArrowDown':
      if (index + columns < count) return index + columns
      return row(count - 1) > row(index) ? count - 1 : null
    case 'k':
    case 'ArrowUp':
      return index - columns >= 0 ? index - columns : null
    case 'h':
    case 'ArrowLeft':
      return index > 0 ? index - 1 : null
    case 'l':
    case 'ArrowRight':
      return index < count - 1 ? index + 1 : null
    default:
      return null
  }
}
