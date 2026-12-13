import { useState } from 'react'
import type { QueryKey } from '@tanstack/react-query'
import type { ReactElement } from 'react'

import type { Folder } from '@/db/schema'
import {
  FolderSheet,
  confirmDelete,
  folderMenuItems,
  stepMove,
} from '~/components/tree'
import type { FolderOption, TreeNode } from '~/components/tree'
import { useAction } from '~/lib/use-action'
import { useMenu } from '~/ui/overlays'
import type { MenuItem } from '~/ui/overlays'

type Fn<I> = (opts: { data: I }) => Promise<unknown>
type Move<K extends string> = Fn<{ kind: K; id: number; parentId: number | null; index: number }>

/**
 * The folder side of a folder app (Bookmarks, Notes, Contacts): the folder
 * menu (new item / subfolder here, edit, move up / down, delete), the
 * folder sheet, and moving items up / down among their siblings.
 */
export function useFolderApp<N extends TreeNode<N>, K extends string>({
  treeKey,
  noun,
  countOf,
  siblingIds,
  flatten,
  createFolder,
  updateFolder,
  deleteFolder,
  move,
  onNewItem,
  onFolderCreated,
}: {
  treeKey: QueryKey
  /** "note", "link", "contact". */
  noun: string
  countOf: (node: N) => number
  /** Ids of the folders (or items) under a parent, in order. */
  siblingIds: (kind: 'folder' | K, parentId: number | null) => Array<number>
  /** The folders a folder may go in (without itself and its subfolders). */
  flatten: (excludeId?: number) => Array<FolderOption>
  createFolder: Fn<{ name: string; parentId: number | null }>
  updateFolder: Fn<{ id: number; name: string; parentId: number | null }>
  deleteFolder: Fn<{ id: number }>
  move: Move<'folder' | K>
  onNewItem: (folderId: number | null) => void
  onFolderCreated?: (parentId: number | null) => void
}) {
  const openMenu = useMenu()
  const [sheet, setSheet] = useState<{ folder: Folder | null; parentId: number | null } | null>(
    null,
  )
  const invalidate = [treeKey]
  const save = useAction(
    async (input: { name: string; parentId: number | null }, folder: Folder | null) => {
      if (folder) await updateFolder({ data: { ...input, id: folder.id } })
      else await createFolder({ data: input })
      onFolderCreated?.(input.parentId)
    },
    { invalidate, failure: "Couldn't save the folder" },
  )
  const remove = useAction((id: number) => deleteFolder({ data: { id } }), { invalidate })
  const moveAction = useAction(
    (input: { kind: 'folder' | K; id: number; parentId: number | null; index: number }) =>
      move({ data: input }),
    { invalidate, failure: "Couldn't move it" },
  )

  /** Move up / Move down entries for an item or folder. */
  function moveItems(kind: 'folder' | K, id: number, parentId: number | null): Array<MenuItem> {
    const siblings = siblingIds(kind, parentId)
    const out: Array<MenuItem> = []
    const up = stepMove(siblings, id, -1)
    const down = stepMove(siblings, id, 1)
    if (up !== null) {
      out.push({
        label: 'Move up',
        icon: 'arrow-up',
        onPress: () => void moveAction.run({ kind, id, parentId, index: up }),
      })
    }
    if (down !== null) {
      out.push({
        label: 'Move down',
        icon: 'arrow-down',
        onPress: () => void moveAction.run({ kind, id, parentId, index: down }),
      })
    }
    return out
  }

  function folderMenu(node: N) {
    const { folder } = node
    const moves = moveItems('folder', folder.id, folder.parentId)
    const up = moves.find((m) => m.label === 'Move up')
    const down = moves.find((m) => m.label === 'Move down')
    const count = countOf(node)
    openMenu({
      title: folder.name,
      items: folderMenuItems({
        newItemLabel: `New ${noun} here`,
        onNewItem: () => onNewItem(folder.id),
        onNewFolder: () => setSheet({ folder: null, parentId: folder.id }),
        onEdit: () => setSheet({ folder, parentId: null }),
        onMoveUp: up?.onPress,
        onMoveDown: down?.onPress,
        onDelete: () =>
          confirmDelete(
            `Delete "${folder.name}"?`,
            `Its subfolders and ${count} ${noun}${count === 1 ? '' : 's'} go too.`,
            async () => {
              await remove.run(folder.id)
            },
          ),
      }),
    })
  }

  const folderSheet: ReactElement = (
    <FolderSheet
      open={sheet !== null}
      onClose={() => setSheet(null)}
      folder={sheet?.folder ?? null}
      parentId={sheet?.parentId ?? null}
      options={flatten(sheet?.folder?.id)}
      onSave={async (input) => {
        await save.run(input, sheet?.folder ?? null)
      }}
    />
  )

  return {
    folderMenu,
    moveItems,
    newFolder: (parentId: number | null = null) => setSheet({ folder: null, parentId }),
    folderSheet,
  }
}

/** The folder ids from `id` up to the top level (to open them all). */
export function ancestry(folders: Array<Folder>, id: number | null) {
  const out: Array<number> = []
  const seen = new Set<number>()
  let current = id
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    out.push(current)
    current = folders.find((f) => f.id === current)?.parentId ?? null
  }
  return out
}
