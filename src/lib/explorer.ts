import { redirect } from '@tanstack/react-router'
import type { ParsedLocation } from '@tanstack/react-router'
import { z } from 'zod'

import { useUi } from '@/stores/ui'

// The phone grid (`components/folder-explorer.tsx`): below `lg` the folder
// apps (Bookmarks, Notes, Tasks, Contacts, Passwords) show one folder at a
// time as a grid of tiles, like a phone's file manager, instead of the
// tree. The folder open is in the URL (`?folder=<id>`, none = top level),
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
  if (cause !== 'enter' || search.folder !== undefined || !isPhone()) return
  const folder = useUi.getState().explorerFolders[app]
  if (folder == null) return
  const params = new URLSearchParams(location.searchStr)
  params.set('folder', String(folder))
  throw redirect({ href: `${location.pathname}?${params}`, replace: true })
}
