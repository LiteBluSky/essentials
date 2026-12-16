import { BookmarkIcon, GlobeIcon, PlusIcon } from 'lucide-react'

import { useRecordLink } from '@/hooks/bookmarks/use-record-link'
import {
  ExplorerEmpty,
  ExplorerGrid,
  ExplorerPath,
  FolderTile,
  ItemTile,
} from '@/components/folder-explorer'
import { Button } from '@/components/ui/button'
import type { Folder } from '@/db/schema'
import { findFolder, hostname } from '@/lib/bookmarks/tree'
import type { Tree } from '@/lib/bookmarks/tree'
import { imageUrl } from '@/lib/images'
import type { OpenEditor } from './editor'
import { FolderMenuItems, LinkMenuItems } from './bookmark-tree'

/** Bookmarks on a phone: one folder's subfolders and links as a grid (see
 * `components/folder-explorer.tsx`). Needs a `TreeDndProvider` around it
 * (the menus' move up / down). */
export function BookmarkExplorer({
  tree,
  path,
  onOpen,
  onUp,
  onEdit,
  cutId,
  onToggleFavorite,
}: {
  tree: Tree
  /** The folders down to the one shown (empty = top level). */
  path: Array<Folder>
  onOpen: (id: number | null) => void
  onUp: () => void
  onEdit: OpenEditor
  cutId: number | null
  onToggleFavorite: (linkId: number) => void
}) {
  const recordLink = useRecordLink()
  const id = path.at(-1)?.id ?? null
  const node = id === null ? undefined : findFolder(tree, id)
  const folders = id === null ? tree.folders : (node?.folders ?? [])
  const links = id === null ? tree.links : (node?.links ?? [])

  return (
    <div className="flex flex-col gap-3">
      <ExplorerPath
        rootLabel="Bookmarks"
        path={path}
        onOpen={onOpen}
        onUp={onUp}
      />
      {!folders.length && !links.length ? (
        <ExplorerEmpty icon={BookmarkIcon}>
          <Button onClick={() => onEdit({ kind: 'link', folderId: id })}>
            <PlusIcon data-icon="inline-start" />
            New link here
          </Button>
        </ExplorerEmpty>
      ) : (
        <ExplorerGrid>
          {folders.map((child) => (
            <FolderTile
              key={child.folder.id}
              folder={child.folder}
              count={child.linkCount}
              menu={
                <FolderMenuItems node={child} onEdit={onEdit} onExpand={noop} />
              }
              onOpen={onOpen}
            />
          ))}
          {links.map((link) => (
            <ItemTile
              key={link.id}
              icon={GlobeIcon}
              image={link.image ? imageUrl(link.image) : undefined}
              linkId={link.id}
              label={link.title}
              detail={hostname(link.url)}
              href={link.url}
              onClick={() => recordLink(link)}
              menu={
                <LinkMenuItems
                  link={link}
                  onEdit={onEdit}
                  onToggleFavorite={onToggleFavorite}
                />
              }
              dimmed={cutId === link.id}
            />
          ))}
        </ExplorerGrid>
      )}
    </div>
  )
}

const noop = () => {}
