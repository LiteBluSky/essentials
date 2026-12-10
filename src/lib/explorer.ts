import { redirect } from '@tanstack/react-router'
import type { ParsedLocation } from '@tanstack/react-router'
import { z } from 'zod'

import { useUi } from '@/stores/ui'

// The folder grid (`components/folder-explorer.tsx`): the folder apps
// (Bookmarks, Notes, Tasks, Contacts, Passwords) show one folder at a time
// as a grid of tiles, like a phone's file manager, instead of the tree:
// always on phones (below `lg`), and on desktop too unless the tree is
// picked (`folderLayout` in stores/ui.ts, the toggle by the search box). The folder open is in the URL (`?folder=<id>`, none = top level),
// so the phone's back button goes back up, and remembered per app
// (`useUi().explorerFolders`) so switching apps and back finds it again.

/** What a grid page keeps in its history entry: the folder it was opened
 * from (0 = top level), so "up" goes back in history when that's the parent
 * (back and up then agree). */
export type ExplorerHistoryState = { explorerFrom?: number }

/** Below `lg` (Tailwind's `max-lg`): where the grid replaces the tree. */
export const PHONE_QUERY = '(width < 64rem)'

export function isPhone() {
  return typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches
}

/** Is the grid on screen (a phone, or the grid picked on desktop)?
 * Browser only. */
export function usesGrid() {
  return isPhone() || useUi.getState().folderLayout === 'grid'
}

/** The grid picked for desktop (live), and the classes that show the tree
 * or the grid to match: `tree` / `grid` on their wrappers, `outside` on
 * what a folder's page hides (the quick lists). */
export function useFolderGrid() {
  const grid = useUi((s) => s.folderLayout === 'grid')
  return {
    grid,
    classes: {
      tree: grid ? 'hidden' : 'max-lg:hidden',
      grid: grid ? '' : 'lg:hidden',
      outside: grid ? 'hidden' : 'max-lg:hidden',
    },
    /** The tree's wrapper: searching shows it (filtered), except on
     * desktop with the grid, where the search is a find in the grid. */
    treeClass: (searching: boolean) =>
      searching ? (grid ? 'lg:hidden' : '') : grid ? 'hidden' : 'max-lg:hidden',
    /** Render the grid? Searching only on desktop with the grid. */
    showGrid: (searching: boolean) => !searching || grid,
    gridClass: (searching: boolean) =>
      searching ? 'max-lg:hidden' : grid ? '' : 'lg:hidden',
  }
}

/** The `?folder=` search param, on each folder app's route. */
export const folderSearch = z
  .number()
  .int()
  .positive()
  .optional()
  .catch(undefined)

type FolderRow = { id: number; name: string; parentId: number | null }

/** The folders from the top level down to `id` (empty at the top level, or
 * for a folder that's gone). */
export function folderPath<T extends FolderRow>(
  folders: Array<T>,
  id: number | null,
): Array<T> {
  const path: Array<T> = []
  const seen = new Set<number>()
  let current = id
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    const at = current
    const folder = folders.find((f) => f.id === at)
    if (!folder) return []
    path.unshift(folder)
    current = folder.parentId
  }
  return path
}

/**
 * A folder app's `beforeLoad`: on a phone, entering the app (switching to
 * it, not moving within it) with no folder in the URL reopens the one its
 * grid showed last. Browser only (the server knows neither).
 */
export function restoreFolder(
  app: string,
  {
    search,
    cause,
    location,
  }: {
    search: { folder?: number }
    cause: 'preload' | 'enter' | 'stay'
    location: ParsedLocation
  },
) {
  if (cause !== 'enter' || search.folder !== undefined || !usesGrid()) return
  const folder = useUi.getState().explorerFolders[app]
  if (folder == null) return
  const params = new URLSearchParams(location.searchStr)
  params.set('folder', String(folder))
  throw redirect({ href: `${location.pathname}?${params}`, replace: true })
}
