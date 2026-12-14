import { useEffect, useRef, useState } from 'react'

import {
  onOpenGlobalSearch,
  onTarget,
  takeTarget,
} from '@/lib/global-search'
import type { SearchApp } from '@/lib/global-search'
import { isShortcut } from '@/lib/shortcuts'

type FolderRow = { id: number; parentId: number | null }

/** Opens the page's global search when asked from outside it
 * (`openGlobalSearch`: the phone's swipe up on the bottom bar). */
export function useGlobalSearchRequest(open: () => void) {
  const latest = useRef(open)
  latest.current = open
  useEffect(() => onOpenGlobalSearch(() => latest.current()), [])
}

// Focus a folder's row once it has rendered (its ancestors were just opened).
function focusFolderRow(id: number, tries = 5) {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(
      `[data-tree-item][data-kind="folder"][data-id="${id}"]`,
    )
    if (!row) {
      if (tries > 0) focusFolderRow(id, tries - 1)
      return
    }
    row.focus()
    row.scrollIntoView({ block: 'center' })
  })
}

/**
 * An app page's side of the global search: `z` opens it (while `enabled`,
 * i.e. no other dialog is open and not typing), and an item picked for this
 * app is opened (`openItem`) or, for a folder, revealed: the search is
 * cleared, the folder and its ancestors expanded and its row focused (and,
 * on a phone, `revealFolder` opens it in the grid).
 */
export function useGlobalSearch({
  app,
  folders,
  setFolderOpen,
  clearSearch,
  openItem,
  revealFolder,
  enabled,
}: {
  app: SearchApp
  folders: Array<FolderRow>
  setFolderOpen: (id: number, open: boolean) => void
  clearSearch: () => void
  /** Opens an item of this app (bookmarks have none: links open directly). */
  openItem?: (id: number) => void
  /** Opens a folder in the phone grid (`useExplorer().reveal`). */
  revealFolder?: (id: number) => void
  enabled: boolean
}) {
  const [open, setOpen] = useState(false)
  useGlobalSearchRequest(() => setOpen(true))

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (!isShortcut(e, 'global.globalSearch')) return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])

  // Always call the latest callbacks from the (stable) listener.
  const latest = useRef({
    folders,
    setFolderOpen,
    clearSearch,
    openItem,
    revealFolder,
  })
  latest.current = {
    folders,
    setFolderOpen,
    clearSearch,
    openItem,
    revealFolder,
  }

  useEffect(() => {
    const handle = () => {
      const target = takeTarget(app)
      if (!target) return
      const { folders: all, ...actions } = latest.current
      if (target.kind === 'item') {
        actions.openItem?.(target.id)
        return
      }
      actions.clearSearch()
      let id: number | null = target.id
      while (id !== null) {
        actions.setFolderOpen(id, true)
        const current: number = id
        id = all.find((f) => f.id === current)?.parentId ?? null
      }
      focusFolderRow(target.id)
      actions.revealFolder?.(target.id)
    }
    handle() // Picked from another app, which navigated here.
    return onTarget(handle)
  }, [app])

  return { open, setOpen }
}
