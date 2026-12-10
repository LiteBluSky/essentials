import { useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'

import { folderPath, usesGrid } from '@/lib/explorer'
import type { ExplorerHistoryState } from '@/lib/explorer'
import { useUi } from '@/stores/ui'

type FolderRow = { id: number; name: string; parentId: number | null }

/**
 * A folder app's phone grid (see `lib/explorer.ts`): the folder open
 * (`?folder=`, null = top level, also for a folder that's gone), the path
 * down to it, and moving around: `open` a folder (a new history entry, so
 * the back button comes back), `up` to the parent (back in history when
 * that's where this page came from, else in place of it), `reveal` (the
 * global search: opens the folder on phones only, the tree reveals it
 * itself). `newIn` is where a header "New …" button creates: the folder
 * open, on phones.
 */
export function useExplorer<T extends FolderRow>(
  app: string,
  folder: number | undefined,
  folders: Array<T>,
) {
  const navigate = useNavigate()
  const router = useRouter()
  const path = useMemo(
    () => folderPath(folders, folder ?? null),
    [folders, folder],
  )
  const current = path.at(-1)?.id ?? null

  const remember = useUi((s) => s.setExplorerFolder)
  useEffect(() => remember(app, current), [remember, app, current])

  const go = (id: number | null, replace: boolean) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        folder: id ?? undefined,
      }),
      // In place of this page, it was opened from where this one was.
      state: (prev: ExplorerHistoryState) =>
        replace ? prev : { ...prev, explorerFrom: current ?? 0 },
      replace,
    } as never)

  const open = (id: number | null) => {
    if (id !== current) go(id, false)
  }

  const up = () => {
    if (current === null) return
    const parent = path.at(-2)?.id ?? null
    const state = router.state.location.state as ExplorerHistoryState
    if (state.explorerFrom === (parent ?? 0)) {
      router.history.back()
    } else {
      go(parent, true)
    }
  }

  return {
    current,
    path,
    open,
    up,
    reveal: (id: number) => {
      if (usesGrid()) open(id)
    },
    newIn: () => (usesGrid() ? current : null),
  }
}
