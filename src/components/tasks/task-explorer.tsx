import { ListChecksIcon, PlusIcon } from 'lucide-react'

import {
  ExplorerEmpty,
  ExplorerGrid,
  ExplorerPath,
  FolderTile,
  countLabel,
} from '@/components/folder-explorer'
import { Button } from '@/components/ui/button'
import type { Folder } from '@/db/schema'
import { findFolder } from '@/lib/tasks/tree'
import type { Tree } from '@/lib/tasks/tree'
import type { OpenEditor } from './editor'
import { FolderMenuItems, TaskList } from './task-tree'

/** Tasks on a phone (the folders view): one folder's subfolders as a grid
 * of tiles, then its tasks as the list view's cards, so they can be ticked
 * off right there (see `components/folder-explorer.tsx`). `tree` is what the
 * view shows (open or completed). Needs a `TreeDndProvider` around it (the
 * menus' move up / down). */
export function TaskExplorer({
  tree,
  path,
  onOpen,
  onUp,
  onEdit,
  onComplete,
  cutId,
}: {
  tree: Tree
  /** The folders down to the one shown (empty = top level). */
  path: Array<Folder>
  onOpen: (id: number | null) => void
  onUp: () => void
  onEdit: OpenEditor
  onComplete: (taskId: number) => void
  cutId: number | null
}) {
  const id = path.at(-1)?.id ?? null
  // A folder this view hides (all its tasks done) shows as empty.
  const node = id === null ? undefined : findFolder(tree, id)
  const folders = id === null ? tree.folders : (node?.folders ?? [])
  const tasks = id === null ? tree.tasks : (node?.tasks ?? [])

  return (
    <div className="flex flex-col gap-3">
      <ExplorerPath rootLabel="Tasks" path={path} onOpen={onOpen} onUp={onUp} />
      {!folders.length && !tasks.length ? (
        <ExplorerEmpty icon={ListChecksIcon}>
          <Button
            onClick={() => onEdit({ kind: 'task', mode: 'edit', folderId: id })}
          >
            <PlusIcon data-icon="inline-start" />
            New task here
          </Button>
        </ExplorerEmpty>
      ) : (
        <>
          {folders.length > 0 && (
            <ExplorerGrid>
              {folders.map((child) => (
                <FolderTile
                  key={child.folder.id}
                  folder={child.folder}
                  detail={countLabel(
                    child.taskCount,
                    'task',
                    'tasks',
                    child.folders.length,
                  )}
                  menu={
                    <FolderMenuItems
                      node={child}
                      onEdit={onEdit}
                      onExpand={noop}
                    />
                  }
                  onOpen={onOpen}
                />
              ))}
            </ExplorerGrid>
          )}
          {tasks.length > 0 && (
            <TaskList
              tasks={tasks}
              pathOf={noPath}
              onEdit={onEdit}
              onComplete={onComplete}
              cutId={cutId}
            />
          )}
        </>
      )}
    </div>
  )
}

const noop = () => {}
// The cards are all in the folder the page is about.
const noPath = () => ''
