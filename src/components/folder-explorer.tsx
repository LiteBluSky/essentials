import { ArrowLeftIcon, FolderIcon, FolderOpenIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useRef } from 'react'

import { Hint } from '@/components/hint'
import { RowContextMenu } from '@/components/row-context-menu'
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import type { Folder } from '@/db/schema'
import {
  folderBorderClass,
  folderIconClass,
  folderTileClass,
} from '@/lib/folder-colors'
import { cn } from '@/lib/utils'
import { overlayOpen } from '@/components/app-switcher'
import { isShortcut } from '@/lib/shortcuts'
import { useRouterState } from '@tanstack/react-router'
import { findActive, firstMatch, markMatches, stepMatch } from '@/lib/grid-find'
import { useUi } from '@/stores/ui'

// The phone grid (below `lg`, see `lib/explorer.ts`): one folder at a time,
// its subfolders as coloured tiles, then its items, like a phone's file
// manager. Shared by every folder app; each app fills the grid with its own
// tiles (and the same menus as its tree rows, on a long press / right
// click).

/** Where the grid is: back up a level, then the path (the app at the top,
 * the folders down to this one; the middle ones folded away when deep).
 * Nothing at the top level. */
export function ExplorerPath({
  rootLabel,
  path,
  onOpen,
  onUp,
}: {
  rootLabel: string
  path: Array<Folder>
  onOpen: (id: number | null) => void
  onUp: () => void
}) {
  const current = path.at(-1)
  const query = useGridFind()
  useTileFocus(path, query)
  // `-` (nav.parent) or Shift+H (the tree's "collapse all"): up a folder,
  // like vim's file browser. Only while this grid is the one on screen;
  // not while typing or with a dialog open.
  const ref = useRef<HTMLDivElement>(null)
  const latestUp = useRef(onUp)
  latestUp.current = onUp
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (!isShortcut(e, 'nav.parent') && !isShortcut(e, 'tree.collapseAll'))
        return
      if (overlayOpen() || ref.current?.offsetParent == null) return
      e.preventDefault()
      latestUp.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  if (!current) return null
  const parent = path.at(-2)
  // Root › … › parent › current once deeper than two levels.
  const shown = path.length > 2 ? path.slice(-2, -1) : path.slice(0, -1)
  const crumb = (label: string, id: number | null) => (
    <BreadcrumbItem className="min-w-0">
      <BreadcrumbLink
        className="truncate"
        render={<button type="button" onClick={() => onOpen(id)} />}
      >
        {label}
      </BreadcrumbLink>
    </BreadcrumbItem>
  )

  return (
    <div ref={ref} className="flex items-center gap-1">
      <Hint label={`Back to ${parent?.name ?? rootLabel}`}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Back to ${parent?.name ?? rootLabel}`}
          onClick={onUp}
        >
          <ArrowLeftIcon />
        </Button>
      </Hint>
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumb(rootLabel, null)}
          <BreadcrumbSeparator />
          {path.length > 2 && (
            <>
              <BreadcrumbItem>
                <BreadcrumbEllipsis />
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          {shown.map((folder) => (
            <Fragment key={folder.id}>
              {crumb(folder.name, folder.id)}
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="flex min-w-0 items-center gap-1.5 font-medium">
              <FolderOpenIcon
                className={cn(
                  'size-4 shrink-0',
                  folderIconClass(current.color),
                )}
              />
              <span className="truncate">{current.name}</span>
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  )
}

/** The tiles: three across on a phone, more as it widens. */
/**
 * Keeps the keyboard in the grid as folders change: going into a folder
 * focuses its first tile; going back up focuses the folder just left (or,
 * a few levels up at once, the one that leads back to it). Not on the
 * first render, nor over a field being typed in or an open dialog.
 */
/**
 * The search as a find in the grid (`lib/grid-find.ts`): marks the
 * matching tiles after every render, and takes `n` / `N` to step through
 * them. Returns the app's search while it's a find, else ''.
 */
function useGridFind() {
  const app = useRouterState({
    select: (s) => s.location.pathname.split('/')[1] ?? '',
  })
  const query = useUi((s) => s.queries[app] ?? '')
  // Re-read when the layout changes.
  useUi((s) => s.folderLayout)
  const find = typeof window !== 'undefined' && findActive(query) ? query : ''
  useEffect(() => markMatches(find))
  useEffect(() => {
    if (!find) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || overlayOpen()) return
      const next = isShortcut(e, 'tree.nextItem')
      if (!next && !isShortcut(e, 'tree.prevItem')) return
      if (!stepMatch(find, next ? 1 : -1)) return
      e.preventDefault()
      e.stopPropagation()
    }
    // Capture: before the (hidden) tree's own n / N.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [find])
  // Typing moves the current match; focus leaving the box drops it.
  useEffect(() => {
    if (!find) return
    const sync = () => markMatches(find)
    document.addEventListener('focusin', sync)
    return () => document.removeEventListener('focusin', sync)
  }, [find])
  return find
}

function useTileFocus(path: Array<Folder>, find: string) {
  const ids = path.map((f) => f.id)
  const key = ids.join('/')
  const before = useRef<Array<number> | null>(null)
  useEffect(() => {
    const prev = before.current
    before.current = ids
    if (prev === null) return
    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      (active.isContentEditable ||
        active.closest('input, textarea, select, [role="dialog"]'))
    )
      return
    if (overlayOpen()) return
    const grid = [
      ...document.querySelectorAll<HTMLElement>('[data-nav="grid"]'),
    ].find((g) => g.offsetParent !== null)
    if (!grid) return
    // Went up: the tile of the folder it came out of.
    const cameFrom =
      prev.length > ids.length && ids.every((id, i) => prev[i] === id)
        ? prev[ids.length]
        : undefined
    // Else, with a find on, its first match here; else the first tile.
    const tile =
      (cameFrom !== undefined &&
        grid.querySelector<HTMLElement>(`[data-folder-tile="${cameFrom}"]`)) ||
      (find && firstMatch(find)) ||
      grid.querySelector<HTMLElement>('[data-nav-item]')
    tile?.focus()
    // Only when the folder changes (its key).
  }, [key])
}

export function ExplorerGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul
      data-nav="grid"
      className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5"
    >
      {children}
    </ul>
  )
}

// A tile: a button the size of its grid cell, its content stacked and
// centred, long names wrapping onto a second line.
// A press shows (`active:`): there's no hover on a phone.
const TILE =
  'h-full w-full flex-col items-center justify-start gap-1.5 px-2 py-3 text-center whitespace-normal active:bg-muted data-find-match:ring-2 data-find-match:ring-primary/30 data-find-current:ring-primary'

/** A folder: its icon in its colour (the tile tinted with it), name and how
 * much is in it; a tap opens it, a long press / right click its menu. */
export function FolderTile({
  folder,
  count,
  menu,
  onOpen,
}: {
  folder: Folder
  /** How many items are in it: a badge under the name. */
  count: number
  menu: React.ReactNode
  onOpen: (id: number) => void
}) {
  return (
    <li>
      <RowContextMenu
        menu={menu}
        render={
          <Button
            data-nav-item
            data-folder-tile={folder.id}
            data-find={folder.name}
            variant="outline"
            className={cn(TILE, folderTileClass(folder.color))}
            onClick={() => onOpen(folder.id)}
          />
        }
      >
        <FolderIcon
          className={cn(
            'size-10',
            folderIconClass(folder.color) || 'fill-muted text-muted-foreground',
          )}
        />
        <TileText label={folder.name} />
        <Badge
          variant={count > 0 ? 'secondary' : 'outline'}
          className={cn(
            'tabular-nums',
            // The folder's colour as its border, like the tile's.
            folder.color && cn('border', folderBorderClass(folder.color)),
          )}
          aria-label={`${count} ${count === 1 ? 'item' : 'items'}`}
        >
          {count}
        </Badge>
      </RowContextMenu>
    </li>
  )
}

/** An item: an icon, its name and a line about it; a tap does what its tree
 * row does (`onClick`, or `href` for a link, opened in a new tab), a long
 * press / right click its menu. */
export function ItemTile({
  icon: Icon,
  iconClassName,
  label,
  detail,
  onClick,
  href,
  menu,
  dimmed,
}: {
  icon: LucideIcon
  iconClassName?: string
  label: string
  detail?: string
  onClick?: () => void
  href?: string
  menu: React.ReactNode
  /** Cut (waiting to be pasted) or otherwise set aside. */
  dimmed?: boolean
}) {
  return (
    <li className={cn(dimmed && 'opacity-50')}>
      <RowContextMenu
        menu={menu}
        render={
          href ? (
            <Button
              data-nav-item
              data-find={label}
              variant="ghost"
              nativeButton={false}
              className={TILE}
              render={<a href={href} target="_blank" rel="noreferrer" />}
              onClick={onClick}
            />
          ) : (
            <Button
              data-nav-item
              data-find={label}
              variant="ghost"
              className={TILE}
              onClick={onClick}
            />
          )
        }
      >
        <Icon className={cn('size-8 text-muted-foreground', iconClassName)} />
        <TileText label={label} detail={detail} />
      </RowContextMenu>
    </li>
  )
}

function TileText({ label, detail }: { label: string; detail?: string }) {
  return (
    <>
      <span className="line-clamp-2 w-full text-sm font-medium break-words">
        {label}
      </span>
      {detail && (
        <span className="line-clamp-1 w-full text-xs font-normal break-all text-muted-foreground">
          {detail}
        </span>
      )}
    </>
  )
}

/** An empty folder's page, with a way to add to it. */
export function ExplorerEmpty({
  icon: Icon,
  children,
}: {
  icon: LucideIcon
  children?: React.ReactNode
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>Nothing here yet</EmptyTitle>
        <EmptyDescription>This folder is empty.</EmptyDescription>
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  )
}
