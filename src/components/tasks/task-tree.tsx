import { format } from 'date-fns'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarClockIcon,
  CalendarOffIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  EyeIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from 'lucide-react'

import { MenuShortcut } from '@/components/menu-shortcut'
import { RowContextMenu } from '@/components/row-context-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useState } from 'react'
import type { Task } from '@/db/schema'
import { useHydrated } from '@/hooks/use-hydrated'
import { useSetDue } from '@/hooks/tasks/use-set-due'
import { plainReferences } from '@/lib/references'
import {
  ageLabel,
  dueLabel,
  duePresets,
  dueOn,
  groupTasks,
  taskTone,
} from '@/lib/tasks/tree'
import type { FolderNode, TaskStatus, TaskTone, Tree } from '@/lib/tasks/tree'
import { folderIconClass } from '@/lib/folder-colors'
import { cn } from '@/lib/utils'
import type { OpenEditor } from './editor'
import { useRootDrop, useShiftItem, useTreeRowDnd } from './tree-dnd'

const INDENT_PX = 20
// Width of the chevron + gap, so task checkboxes line up with folder icons.
const CHEVRON_PX = 22

// Drop indicator: a line above/below the row (inset to its indent), or a
// highlighted row when dropping inside a folder. Driven by `data-drop`.
const DROP_ROW = cn(
  'relative rounded-lg',
  'before:pointer-events-none before:absolute before:right-0 before:left-(--row-indent) before:h-0.5 before:rounded-full before:bg-primary before:opacity-0',
  'data-[drop=before]:before:-top-px data-[drop=before]:before:opacity-100',
  'data-[drop=after]:before:-bottom-px data-[drop=after]:before:opacity-100',
  'data-[drop=inside]:bg-accent data-dragging:opacity-50',
)

// A task ticked off in the open view (or reopened in the done view) stays a
// moment, struck through, then fades out before it leaves the list (
// page keeps it that long: its `leaving` set). The list's wrapper says which
// view it is (`data-view`).
export const LEAVING = cn(
  'transition-opacity duration-500',
  'in-data-[view=open]:data-done:opacity-0 in-data-[view=open]:data-done:delay-700',
  'in-data-[view=done]:not-data-done:opacity-0 in-data-[view=done]:not-data-done:delay-700',
)

// Red after 3 days, yellow after 1, green once done.
const CHECK_TONE: Record<TaskTone, string> = {
  overdue: 'border-destructive',
  due: 'border-warning',
  done: 'data-checked:border-success data-checked:bg-success dark:data-checked:bg-success',
  fresh: '',
}
const AGE_TONE: Record<TaskTone, string> = {
  overdue: 'text-destructive',
  due: 'text-warning',
  done: 'text-success',
  fresh: 'text-muted-foreground',
}

type TaskActions = {
  onEdit: OpenEditor
  /** Complete an open task / reopen a done one. */
  onComplete: (taskId: number) => void
}

type TreeProps = TaskActions & {
  expanded: ReadonlySet<number>
  /** While searching every visible folder is forced open. */
  forceOpen: boolean
  onToggle: (id: number, open: boolean) => void
  /** Task currently cut (keyboard `x`), shown dimmed until pasted. */
  cutId: number | null
}

/** Tasks grouped in their folders (the `v` toggle's "Folders"). */
export function TaskTree({ tree, ...props }: TreeProps & { tree: Tree }) {
  return (
    <div className="flex flex-col gap-2">
      <ul role="tree" className="flex flex-col">
        <Level folders={tree.folders} tasks={tree.tasks} depth={0} {...props} />
      </ul>
      <RootDropZone />
    </div>
  )
}

/** Every task without folders (the `v` toggle's "List"): grids of cards
 * of one size under a heading per day (`groupTasks`: No due date, Overdue,
 * Today…; done: the day completed), each card with its folder path,
 * title and description (both cut short with an ellipsis when too long).
 * Days are the browser's, so one ungrouped grid until hydrated. */
export function TaskList({
  tasks,
  status,
  pathOf,
  cutId,
  ...actions
}: TaskActions & {
  tasks: Array<Task>
  /** Group by day for this view; none = one grid as given (a folder's
   * tasks on a phone). */
  status?: TaskStatus
  pathOf: (folderId: number | null) => string
  cutId: number | null
}) {
  const hydrated = useHydrated()
  const groups =
    hydrated && status
      ? groupTasks(tasks, status)
      : [{ key: 'all', label: '', tasks }]
  return (
    <div role="tree" className="flex flex-col gap-6">
      {groups.map((group) => (
        <section
          key={group.key}
          aria-labelledby={group.label ? `tasks-${group.key}` : undefined}
          className="flex flex-col gap-2"
        >
          {group.label && (
            <h2
              id={`tasks-${group.key}`}
              className={cn(
                'flex items-baseline gap-2 px-1 text-sm font-medium',
                group.key === 'overdue'
                  ? 'text-destructive'
                  : group.key === 'today'
                    ? 'text-foreground'
                    : 'text-muted-foreground',
              )}
            >
              {group.label}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {group.tasks.length}
              </span>
            </h2>
          )}
          <ul
            role="group"
            data-grid
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3"
          >
            {group.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                path={pathOf(task.folderId)}
                isCut={cutId === task.id}
                {...actions}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** A task in the list's grid. Every card is the same size: the title (2
 * lines) and the description (3 lines) end in an ellipsis when longer. The
 * title is the card's focusable item (the tree keys) and stretches over
 * whole card, so a click anywhere opens it; the box and the menu sit above. */
function TaskCard({
  task,
  path,
  isCut,
  onEdit,
  onComplete,
}: TaskActions & { task: Task; path: string; isCut: boolean }) {
  const done = task.completedAt !== null
  // Just something to do: no due date and not done yet. Listed first, with a
  // dashed edge and an icon (its age still colours it as it gets older).
  const undated = !done && task.dueAt === null
  return (
    <RowContextMenu
      menu={
        <TaskMenuItems task={task} onEdit={onEdit} onComplete={onComplete} />
      }
      render={
        <li
          role="treeitem"
          data-tree-row
          data-cut={isCut || undefined}
          data-done={done || undefined}
          className={cn('group/row data-cut:opacity-50', LEAVING)}
        />
      }
    >
      <Card
        size="sm"
        data-undated={undated || undefined}
        className="relative h-44 gap-2 transition-colors hover:bg-accent/50 active:bg-accent/50 max-sm:h-auto max-sm:min-h-24 has-[[data-tree-item]:focus-visible]:ring-2 has-[[data-tree-item]:focus-visible]:ring-ring has-[[data-find-match]]:ring-2 has-[[data-find-match]]:ring-primary/30 has-[[data-find-current]]:ring-primary data-undated:border data-undated:border-dashed data-undated:border-foreground/30 data-undated:ring-0"
      >
        <CardHeader className="flex items-center gap-1">
          <span className="relative z-10 -ml-2 flex">
            <TaskCheck task={task} onComplete={onComplete} />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {path}
          </span>
          {undated && (
            <CalendarOffIcon
              role="img"
              aria-label="No due date"
              className="size-3.5 shrink-0 text-muted-foreground"
            >
              <title>No due date</title>
            </CalendarOffIcon>
          )}
          <TaskAge task={task} />
          <span className="relative z-10 -my-1 -mr-1 flex">
            <TaskMenu task={task} onEdit={onEdit} onComplete={onComplete} />
          </span>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col gap-1">
          <Button
            data-tree-item
            data-kind="task"
            data-id={task.id}
            data-parent-id={task.folderId ?? ''}
            data-find={task.title}
            variant="ghost"
            className="h-auto shrink-0 justify-start p-0 text-left whitespace-normal after:absolute after:inset-0 hover:bg-transparent focus-visible:border-transparent focus-visible:ring-0 dark:hover:bg-transparent"
            onClick={() =>
              onEdit({ kind: 'task', mode: 'view', taskId: task.id })
            }
          >
            <CardTitle
              className={cn(
                'line-clamp-2 break-words',
                done && 'text-muted-foreground line-through',
              )}
            >
              {task.title}
            </CardTitle>
          </Button>

          {task.description && (
            <CardDescription className="line-clamp-3 break-words max-sm:line-clamp-2 whitespace-pre-line">
              {plainReferences(task.description)}
            </CardDescription>
          )}
        </CardContent>
      </Card>
    </RowContextMenu>
  )
}

function RootDropZone() {
  const { visible, active, dropProps } = useRootDrop()
  if (!visible) return null
  return (
    <div
      {...dropProps}
      data-active={active || undefined}
      className="rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground data-active:border-primary data-active:bg-accent data-active:text-accent-foreground"
    >
      Drop here to move to the top level
    </div>
  )
}

function Level({
  folders,
  tasks,
  depth,
  ...props
}: TreeProps & {
  folders: Array<FolderNode>
  tasks: Array<Task>
  depth: number
}) {
  return (
    <>
      {folders.map((node) => (
        <FolderRow key={node.folder.id} node={node} depth={depth} {...props} />
      ))}
      {tasks.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          depth={depth}
          onEdit={props.onEdit}
          onComplete={props.onComplete}
          isCut={props.cutId === task.id}
          canShift
        />
      ))}
    </>
  )
}

function FolderRow({
  node,
  depth,
  ...props
}: TreeProps & { node: FolderNode; depth: number }) {
  const { folder } = node
  const open = props.forceOpen || props.expanded.has(folder.id)
  const isEmpty = !node.folders.length && !node.tasks.length
  const item = { kind: 'folder', id: folder.id } as const
  const { rowProps, dropZone, isDragging } = useTreeRowDnd(
    item,
    { kind: 'folder', node },
    folder.name,
  )
  const indent = depth * INDENT_PX
  // The hover menu's and the right click / long press menu's items.
  const menu = (
    <FolderMenuItems
      node={node}
      onEdit={props.onEdit}
      onExpand={(id) => props.onToggle(id, true)}
    />
  )

  return (
    <li role="treeitem" aria-expanded={open}>
      <Collapsible
        open={open}
        onOpenChange={(next) => props.onToggle(folder.id, next)}
      >
        <RowContextMenu
          menu={menu}
          render={
            <div
              {...rowProps}
              data-tree-row
              data-drop={dropZone}
              data-dragging={isDragging || undefined}
              className={cn('group/row flex items-center gap-1', DROP_ROW)}
              style={
                {
                  paddingLeft: indent,
                  '--row-indent': `${indent}px`,
                } as React.CSSProperties
              }
            />
          }
        >
          <CollapsibleTrigger
            data-tree-item
            data-kind="folder"
            data-id={folder.id}
            data-parent-id={folder.parentId ?? ''}
            render={
              <Button
                variant="ghost"
                className="min-w-0 flex-1 justify-start"
              />
            }
          >
            {open ? (
              <ChevronDownIcon data-icon="inline-start" />
            ) : (
              <ChevronRightIcon data-icon="inline-start" />
            )}
            {open ? (
              <FolderOpenIcon className={folderIconClass(folder.color)} />
            ) : (
              <FolderIcon className={folderIconClass(folder.color)} />
            )}
            <span className="truncate">{folder.name}</span>
            {node.taskCount > 0 && (
              <Badge variant="secondary" className="ml-auto">
                {node.taskCount}
              </Badge>
            )}
          </CollapsibleTrigger>
          <RowMenu label={`Actions for ${folder.name}`}>{menu}</RowMenu>
        </RowContextMenu>
        <CollapsibleContent>
          <ul role="group" className="flex flex-col">
            {isEmpty ? (
              <li
                className="py-1.5 text-sm text-muted-foreground"
                style={{
                  paddingLeft: (depth + 1) * INDENT_PX + CHEVRON_PX + 10,
                }}
              >
                Empty
              </li>
            ) : (
              <Level
                folders={node.folders}
                tasks={node.tasks}
                depth={depth + 1}
                {...props}
              />
            )}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}

/** A folder's actions: its tree row's menus and its phone grid tile's. */
export function FolderMenuItems({
  node,
  onEdit,
  onExpand,
}: {
  node: FolderNode
  onEdit: OpenEditor
  /** Opens the folder in the tree before adding to it. */
  onExpand: (id: number) => void
}) {
  const { folder } = node
  const shift = useShiftItem({ kind: 'folder', id: folder.id }, folder.parentId)
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuItem
          onClick={() => {
            onExpand(folder.id)
            onEdit({
              kind: 'task',
              mode: 'edit',
              folderId: folder.id,
            })
          }}
        >
          <PlusIcon />
          New task here…
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            onExpand(folder.id)
            onEdit({ kind: 'folder', parentId: folder.id })
          }}
        >
          <FolderPlusIcon />
          New subfolder…
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            onEdit({
              kind: 'folder',
              folder,
              parentId: folder.parentId,
            })
          }
        >
          <PencilIcon />
          Edit or move…
          <MenuShortcut id="tree.edit" />
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <ShiftItems shift={shift} />
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => onEdit({ kind: 'delete-folder', node })}
        >
          <Trash2Icon />
          Delete
          <MenuShortcut id="tree.delete" />
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}

function TaskRow({
  task,
  depth,
  isCut,
  canShift = false,
  onEdit,
  onComplete,
}: TaskActions & {
  task: Task
  depth: number
  isCut: boolean
  /** Offer move up/down (only where the tree's order is shown). */
  canShift?: boolean
}) {
  const item = { kind: 'task', id: task.id } as const
  const { rowProps, dropZone, isDragging } = useTreeRowDnd(
    item,
    { kind: 'task', task },
    task.title,
  )
  const indent = depth * INDENT_PX

  return (
    <RowContextMenu
      menu={
        <TaskMenuItems
          task={task}
          onEdit={onEdit}
          onComplete={onComplete}
          canShift={canShift}
        />
      }
      render={
        <li
          role="treeitem"
          {...rowProps}
          data-tree-row
          data-drop={dropZone}
          data-dragging={isDragging || undefined}
          data-cut={isCut || undefined}
          data-done={task.completedAt !== null || undefined}
          className={cn(
            'group/row flex items-center gap-1 data-cut:opacity-50',
            DROP_ROW,
            LEAVING,
          )}
          style={
            {
              paddingLeft: indent,
              '--row-indent': `${indent}px`,
            } as React.CSSProperties
          }
        />
      }
    >
      <TaskCheck task={task} onComplete={onComplete} />

      <Button
        data-tree-item
        data-kind="task"
        data-id={task.id}
        data-parent-id={task.folderId ?? ''}
        variant="ghost"
        className="min-w-0 flex-1 justify-start"
        onClick={() => onEdit({ kind: 'task', mode: 'view', taskId: task.id })}
      >
        <TaskTitle task={task} />
        <TaskAge task={task} className="ml-auto" />
      </Button>

      <TaskMenu
        task={task}
        onEdit={onEdit}
        onComplete={onComplete}
        canShift={canShift}
      />
    </RowContextMenu>
  )
}

/** The task's tick box, coloured by its age (green once done). */
export function TaskCheck({
  task,
  onComplete,
}: {
  task: Task
  onComplete: (taskId: number) => void
}) {
  const done = task.completedAt !== null
  const tone = useTone(task)
  // Ticking it off pops the box (not on load: only after a click).
  const [pop, setPop] = useState(false)
  return (
    // Same footprint as a folder row's chevron, so rows line up.
    <span className="flex w-8 shrink-0 justify-center">
      <Checkbox
        checked={done}
        data-pop={pop || undefined}
        onAnimationEnd={() => setPop(false)}
        onCheckedChange={(checked) => {
          setPop(checked)
          onComplete(task.id)
        }}
        aria-label={
          done ? `Reopen “${task.title}”` : `Complete “${task.title}”`
        }
        className={cn(
          'transition-colors motion-safe:data-pop:animate-[task-pop_320ms_ease-out]',
          CHECK_TONE[tone],
        )}
      />
    </span>
  )
}

export function TaskTitle({ task }: { task: Task }) {
  return (
    <span
      className={cn(
        'truncate',
        task.completedAt && 'text-muted-foreground line-through',
      )}
    >
      {task.title}
    </span>
  )
}

/** The task's colour. Ages depend on the browser's timezone, so until
 * hydration an open task is shown uncoloured (the server can't know it). */
function useTone(task: Task): TaskTone {
  const hydrated = useHydrated()
  if (task.completedAt) return 'done'
  return hydrated ? taskTone(task) : 'fresh'
}

/** When an open task is due ("tomorrow 09:00"), else how long it has been
 * open ("today", "3 days"), in its colour. */
export function TaskAge({
  task,
  className,
}: {
  task: Task
  className?: string
}) {
  const hydrated = useHydrated()
  const tone = useTone(task)
  return (
    <span
      className={cn('shrink-0 text-xs tabular-nums', AGE_TONE[tone], className)}
    >
      {!hydrated
        ? null
        : task.dueAt && !task.completedAt
          ? dueLabel(task.dueAt)
          : ageLabel(task)}
    </span>
  )
}

/** A task's hover `…` menu (tree rows, the list and "Up next"). */
export function TaskMenu({
  task,
  onEdit,
  onComplete,
  canShift = false,
}: TaskActions & { task: Task; canShift?: boolean }) {
  return (
    <RowMenu label={`Actions for ${task.title}`}>
      <TaskMenuItems
        task={task}
        onEdit={onEdit}
        onComplete={onComplete}
        canShift={canShift}
      />
    </RowMenu>
  )
}

/** A task's actions: in its hover menu and on right click / long press. */
export function TaskMenuItems({
  task,
  onEdit,
  onComplete,
  canShift = false,
}: TaskActions & { task: Task; canShift?: boolean }) {
  const shift = useShiftItem({ kind: 'task', id: task.id }, task.folderId)
  const done = task.completedAt !== null

  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuItem
          onClick={() =>
            onEdit({ kind: 'task', mode: 'view', taskId: task.id })
          }
        >
          <EyeIcon />
          Open
          <MenuShortcut id="tree.open" />
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            onEdit({
              kind: 'task',
              mode: 'edit',
              task,
              folderId: task.folderId,
            })
          }
        >
          <PencilIcon />
          Edit or move…
          <MenuShortcut id="tree.edit" />
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => onComplete(task.id)}>
          {done ? <RotateCcwIcon /> : <CircleCheckIcon />}
          {done ? 'Reopen' : 'Complete'}
          <MenuShortcut id="tasks.complete" />
        </DropdownMenuItem>
        {!done && <DueSubmenu task={task} />}
      </DropdownMenuGroup>
      {canShift && <ShiftItems shift={shift} />}
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => onEdit({ kind: 'delete-task', task })}
        >
          <Trash2Icon />
          Delete
          <MenuShortcut id="tree.delete" />
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}

/** "Due ›": move an open task to a quick day (`duePresets`, keeping its
 * time) or take its due date away. In every task menu, and the Calendar's
 * task strips. */
export function DueSubmenu({
  task,
}: {
  task: Pick<Task, 'id' | 'title' | 'dueAt'>
}) {
  const setDue = useSetDue()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <CalendarClockIcon />
        Due
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup>
          {duePresets().map((preset) => (
            <DropdownMenuItem
              key={preset.key}
              onClick={() => setDue(task, dueOn(preset.day, task.dueAt))}
            >
              {preset.label}
              <span className="ml-auto pl-4 text-xs text-muted-foreground">
                {format(preset.day, 'EEE d')}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {task.dueAt && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => setDue(task, null)}>
                <CalendarOffIcon />
                No due date
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function ShiftItems({
  shift,
}: {
  shift: { up?: () => void; down?: () => void }
}) {
  if (!shift.up && !shift.down) return null
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem disabled={!shift.up} onClick={shift.up}>
          <ArrowUpIcon />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!shift.down} onClick={shift.down}>
          <ArrowDownIcon />
          Move down
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}

function RowMenu({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
