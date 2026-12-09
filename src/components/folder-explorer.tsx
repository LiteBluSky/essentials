import { ArrowLeftIcon, FolderIcon, FolderOpenIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Fragment } from 'react'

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
import { folderIconClass, folderTileClass } from '@/lib/folder-colors'
import { cn } from '@/lib/utils'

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
    <div className="flex items-center gap-1">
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
export function ExplorerGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
      {children}
    </ul>
  )
}

// A tile: a button the size of its grid cell, its content stacked and
// centred, long names wrapping onto a second line.
// A press shows (`active:`): there's no hover on a phone.
const TILE =
  'h-full w-full flex-col items-center justify-start gap-1.5 px-2 py-3 text-center whitespace-normal active:bg-muted'

/** A folder: its icon in its colour (the tile tinted with it), name and how
 * much is in it; a tap opens it, a long press / right click its menu. */
export function FolderTile({
  folder,
  detail,
  menu,
  onOpen,
}: {
  folder: Folder
  /** Under the name, e.g. "3 notes". */
  detail?: string
  menu: React.ReactNode
  onOpen: (id: number) => void
}) {
  return (
    <li>
      <RowContextMenu
        menu={menu}
        render={
          <Button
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
        <TileText label={folder.name} detail={detail} />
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
              variant="ghost"
              nativeButton={false}
              className={TILE}
              render={<a href={href} target="_blank" rel="noreferrer" />}
            />
          ) : (
            <Button variant="ghost" className={TILE} onClick={onClick} />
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

/** "3 notes", "1 note"; with no items "2 folders", else "Empty". */
export function countLabel(
  count: number,
  one: string,
  many: string,
  folders = 0,
) {
  if (count > 0) return `${count} ${count === 1 ? one : many}`
  if (folders > 0) return `${folders} ${folders === 1 ? 'folder' : 'folders'}`
  return 'Empty'
}
