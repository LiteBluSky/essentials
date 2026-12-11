import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  CalendarDaysIcon,
  CalendarIcon,
  CircleCheckBigIcon,
  CircleIcon,
  FolderTreeIcon,
  ListChecksIcon,
  ListIcon,
  PartyPopperIcon,
  XIcon,
} from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'

import { CalendarDialog } from '@/components/tasks/calendar-dialog'
import type { EditorState } from '@/components/tasks/editor'
import { EditorDialogs } from '@/components/tasks/editor-dialogs'
import { ImportExportMenu } from '@/components/tasks/import-export-menu'
import { ShortcutsDialog } from '@/components/tasks/shortcuts-dialog'
import { TaskList, TaskTree } from '@/components/tasks/task-tree'
import { TreeDndProvider } from '@/components/tasks/tree-dnd'
import { UpNext } from '@/components/tasks/up-next'
import { TaskExplorer } from '@/components/tasks/task-explorer'
import { AppFooter } from '@/components/app-footer'
import {
  AppHeader,
  NewFolderButton,
  NewItemButton,
} from '@/components/app-header'
import {
  EmptyTree,
  FolderLayoutToggle,
  NoMatches,
  TreeSearch,
} from '@/components/tree-page'
import { AssistantBox } from '@/components/assistant-box'
import { GlobalSearch } from '@/components/global-search'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Separator } from '@/components/ui/separator'
import { useCompleteTask } from '@/hooks/tasks/use-complete-task'
import { useCutTask } from '@/hooks/tasks/use-cut-task'
import { useHydrated } from '@/hooks/use-hydrated'
import { useTaskView } from '@/hooks/tasks/use-task-view'
import { useTreeKeyboard } from '@/hooks/tasks/use-tree-keyboard'
import { useExpandedFolders } from '@/hooks/use-expanded-folders'
import { useExplorer } from '@/hooks/use-explorer'
import { folderSearch, restoreFolder, useFolderGrid } from '@/lib/explorer'
import { cn } from '@/lib/utils'
import { useGlobalSearch } from '@/hooks/use-global-search'
import { APP_NAME } from '@/lib/config'
import { useTreeQuery } from '@/stores/ui'
import { useShortcutLabels, useShortcuts } from '@/lib/shortcuts'
import type { TaskInput } from '@/lib/tasks/schemas'
import {
  buildTree,
  filterDay,
  filterStatus,
  filterTree,
  findFolder,
  flatTasks,
  folderPath,
  todayName,
  UP_NEXT_KEYS,
  upNext,
} from '@/lib/tasks/tree'
import { databasesQueryOptions } from '@/server/databases.functions'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { tasksTreeQueryOptions } from '@/server/tasks.functions'
import { ShortcutKey } from '@/components/shortcut-key'
import { Hint } from '@/components/hint'

export const Route = createFileRoute('/tasks')({
  // `?day=YYYY-MM-DD` (from the Calendar's `o`): open filtered to that day.
  validateSearch: z.object({
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
    // The folder the phone grid shows (lib/explorer.ts).
    folder: folderSearch,
  }),
  beforeLoad: (ctx) => restoreFolder('tasks', ctx),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(tasksTreeQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Tasks · ${APP_NAME}` }] }),
  component: Home,
})

function Home() {
  const keyLabel = useShortcutLabels()
  const queryClient = useQueryClient()
  const { data } = useSuspenseQuery(tasksTreeQueryOptions)
  const tree = useMemo(() => buildTree(data.folders, data.tasks), [data])

  // `t`: open / completed tasks; `v`: in folders / one flat list.
  const { view, setStatus, setLayout, toggleStatus, toggleLayout } =
    useTaskView()
  // Ticked off (or reopened) just now: kept in the view a moment while it
  // fades out (task-tree.tsx, `LEAVING`).
  const completeTask = useCompleteTask()
  const [leaving, setLeaving] = useState<ReadonlySet<number>>(new Set())
  const complete = (id: number) => {
    if (completeTask(id) === null) return
    setLeaving((ids) => new Set(ids).add(id))
    setTimeout(
      () =>
        setLeaving((ids) => {
          const next = new Set(ids)
          next.delete(id)
          return next
        }),
      LEAVE_MS,
    )
  }
  // A view switch drops them at once.
  useEffect(() => setLeaving(new Set()), [view.status])
  const shown = useMemo(
    () => filterStatus(tree, view.status, leaving),
    [tree, view.status, leaving],
  )

  // A day picked in the calendar (`YYYY-MM-DD`): only tasks dated that day.
  // Also given as `?day=` (Calendar app), then dropped from the URL so the
  // chip / `q` clears it as usual.
  const search = Route.useSearch()
  const navigateTasks = useNavigate({ from: '/tasks' })
  const [day, setDay] = useState<string | null>(search.day ?? null)
  useEffect(() => {
    if (!search.day) return
    setDay(search.day)
    void navigateTasks({
      search: (prev) => ({ ...prev, day: undefined }),
      replace: true,
    })
  }, [search.day, navigateTasks])
  const dated = useMemo(
    () => (day ? filterDay(shown, day) : shown),
    [shown, day],
  )
  // Kept across app switches (stores/ui.ts).
  const [query, setQuery] = useTreeQuery('tasks')
  const visible = useMemo(() => filterTree(dated, query), [dated, query])
  const searching = query.trim().length > 0
  // Any filter on (search or day): folders forced open, no drag and drop.
  const filtering = searching || day !== null
  const flat = useMemo(
    () => (view.layout === 'list' ? flatTasks(visible, view.status) : []),
    [visible, view],
  )
  // Dated in the browser's timezone, so only once hydrated.
  const hydrated = useHydrated()
  const next = useMemo(
    () => (hydrated ? upNext(data.tasks) : null),
    [hydrated, data.tasks],
  )

  const { expanded, setOpen, collapseAll } = useExpandedFolders('tasks')
  // Phones, in the folders view: one folder at a time, as a grid.
  const explorer = useExplorer('tasks', search.folder, data.folders)
  // Desktop: the grid (default) or the tree (the toggle by the search).
  const folderGrid = useFolderGrid()
  const inFolder = explorer.current !== null

  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const openEditor = (state: EditorState) => {
    setEditor(state)
    setEditorOpen(true)
  }
  // New tasks go to the top level unless a folder is given, not due unless a
  // day is given (from the calendar).
  const newTask = (folderId: TaskInput['folderId'] = null, date?: Date) => {
    if (typeof folderId === 'number') setOpen(folderId, true)
    openEditor({ kind: 'task', mode: 'edit', folderId, date })
  }
  // A dated task (or a day) in the Calendar app, there.
  const navigate = useNavigate()
  const showInCalendar = (on: string, taskId?: number) =>
    void navigate({ to: '/calendar', search: { day: on, task: taskId } })

  // After saving, open the folders leading to the task so it's on screen.
  const revealTask = (id: number) => {
    const latest = queryClient.getQueryData(tasksTreeQueryOptions.queryKey)
    let folderId = latest?.tasks.find((t) => t.id === id)?.folderId ?? null
    while (folderId !== null) {
      setOpen(folderId, true)
      const current: number = folderId
      folderId = latest?.folders.find((f) => f.id === current)?.parentId ?? null
    }
  }

  // `z` / the header button: search every app. Picks for this app land here.
  const globalSearch = useGlobalSearch({
    app: 'tasks',
    folders: data.folders,
    setFolderOpen: setOpen,
    clearSearch: () => {
      setQuery('')
      setDay(null)
      setLayout('folders')
    },
    openItem: (id) => openEditor({ kind: 'task', mode: 'view', taskId: id }),
    revealFolder: explorer.reveal,
    enabled: !editorOpen && !helpOpen && !calendarOpen,
  })
  const dialogOpen = editorOpen || helpOpen || calendarOpen || globalSearch.open

  const searchRef = useRef<HTMLInputElement>(null)
  const focusSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }
  const clipboard = useCutTask({
    tree,
    tasks: data.tasks,
    onExpand: (id) => setOpen(id, true),
  })

  const treeRef = useRef<HTMLDivElement>(null)
  useTreeKeyboard({
    containerRef: treeRef,
    expanded,
    setOpen,
    collapseAll,
    onSearch: focusSearch,
    onClearSearch: () => {
      if (!filtering) return false
      // Folders stop being forced open, so expand the focused row's
      // ancestors to keep it visible (and focused).
      const active = document.activeElement
      let parentId =
        active instanceof HTMLElement && active.dataset.parentId
          ? Number(active.dataset.parentId)
          : null
      while (parentId !== null) {
        setOpen(parentId, true)
        const id: number = parentId
        parentId = data.folders.find((f) => f.id === id)?.parentId ?? null
      }
      setQuery('')
      setDay(null)
      return true
    },
    onHelp: () => setHelpOpen(true),
    onEdit: (kind, id) => {
      if (kind === 'folder') {
        const folder = data.folders.find((f) => f.id === id)
        if (folder) openEditor({ kind, folder, parentId: folder.parentId })
      } else {
        const task = data.tasks.find((t) => t.id === id)
        if (task) {
          openEditor({ kind, mode: 'edit', task, folderId: task.folderId })
        }
      }
    },
    onDelete: (kind, id) => {
      if (kind === 'folder') {
        const node = findFolder(tree, id)
        if (node) openEditor({ kind: 'delete-folder', node })
      } else {
        const task = data.tasks.find((t) => t.id === id)
        if (task) openEditor({ kind: 'delete-task', task })
      }
    },
    // Nothing pointed at: the folder the grid shows (else top level).
    onNew: (pointed) => newTask(pointed ?? explorer.newIn()),
    onComplete: complete,
    onToggleDone: toggleStatus,
    onToggleLayout: toggleLayout,
    onCut: clipboard.cut,
    onPaste: clipboard.paste,
    onCancelCut: clipboard.cancel,
    onOpenUpNext: (index) => {
      const task = index < UP_NEXT_KEYS ? next?.tasks.at(index) : undefined
      if (task) openEditor({ kind: 'task', mode: 'view', taskId: task.id })
    },
    onCalendar: () => setCalendarOpen(true),
    enabled: !dialogOpen,
  })
  // Disabled while a dialog is open so shortcuts don't stack editors.
  useShortcuts(
    {
      'global.search': focusSearch,
      'global.newFolder': () => openEditor({ kind: 'folder', parentId: null }),
    },
    !dialogOpen,
  )

  const isEmpty = !tree.folders.length && !tree.tasks.length
  const noneShown =
    view.layout === 'list'
      ? !flat.length
      : !visible.folders.length && !visible.tasks.length
  // Phones: the folders view as a grid, one folder at a time.
  const grid = view.layout === 'folders' && !filtering
  // Desktop grid: a search (no day filter) finds in the grid instead
  // (lib/grid-find.ts); phones still filter into the tree.
  const finding =
    folderGrid.grid && view.layout === 'folders' && searching && day === null
  const pathOf = (folderId: number | null) =>
    folderPath(tree, folderId).join(' / ')

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <AppHeader
        actions={
          <>
            <NewFolderButton
              onClick={() =>
                openEditor({ kind: 'folder', parentId: explorer.newIn() })
              }
            />
            <NewItemButton
              label="New task"
              shortcut="tree.new"
              onClick={() => newTask(explorer.newIn())}
            />
          </>
        }
        tools={
          <Hint label={`Calendar (${keyLabel('tasks.calendar')})`}>
            <Button
              variant="outline"
              size="icon"
              aria-label="Calendar"
              onClick={() => setCalendarOpen(true)}
            >
              <CalendarDaysIcon />
            </Button>
          </Hint>
        }
        menu={<ImportExportMenu tree={tree} />}
        onSearch={() => globalSearch.setOpen(true)}
        onHelp={() => setHelpOpen(true)}
      />

      <AssistantBox enabled={!dialogOpen} />

      {/* Own provider so the menu's move up/down works outside the tree.
          On a phone a folder's page shows just the folder. */}
      <div
        className={cn(
          'contents',
          inFolder && view.layout === 'folders' && folderGrid.classes.outside,
        )}
      >
        <TreeDndProvider
          tree={tree}
          shown={shown}
          enabled={false}
          onExpand={(id) => setOpen(id, true)}
        >
          <UpNext next={next} onEdit={openEditor} onComplete={complete} />
        </TreeDndProvider>
      </div>

      <div className="flex flex-wrap gap-2">
        <TreeSearch
          className="min-w-48 flex-1"
          inputRef={searchRef}
          treeRef={treeRef}
          placeholder="Search tasks…"
          value={query}
          onChange={setQuery}
        />
        {day && (
          <Button
            variant="secondary"
            aria-label={`Showing tasks dated ${day}. Clear the date filter`}
            onClick={() => setDay(null)}
          >
            <CalendarIcon data-icon="inline-start" />
            {format(parseISO(day), 'd MMM yyyy')}
            <ShortcutKey id="tree.clearSearch" className="max-lg:hidden" />
            <XIcon data-icon="inline-end" />
          </Button>
        )}
        <div className="flex gap-2 max-lg:w-full max-lg:justify-between">
          <ButtonGroup aria-label="Which tasks">
            <ViewButton
              active={view.status === 'open'}
              onClick={() => setStatus('open')}
            >
              <CircleIcon data-icon="inline-start" />
              Open
            </ViewButton>

            <ViewButton
              active={view.status === 'done'}
              onClick={() => setStatus('done')}
            >
              <CircleCheckBigIcon data-icon="inline-start" />
              Done
            </ViewButton>
          </ButtonGroup>
          {view.layout === 'folders' && <FolderLayoutToggle keys={false} />}
          <ButtonGroup aria-label="Layout">
            <Hint label={`Group in folders (${keyLabel('tasks.layout')})`}>
              <ViewButton
                active={view.layout === 'folders'}
                onClick={() => setLayout('folders')}
                aria-label="Folders"
              >
                <FolderTreeIcon />
              </ViewButton>
            </Hint>
            <Hint
              label={`One list: to do first, then soonest due (${keyLabel('tasks.layout')})`}
            >
              <ViewButton
                active={view.layout === 'list'}
                onClick={() => setLayout('list')}
                aria-label="List"
              >
                <ListIcon />
              </ViewButton>
            </Hint>
          </ButtonGroup>
        </div>
      </div>

      <Separator />

      {isEmpty ? (
        <EmptyTree
          icon={<ListChecksIcon />}
          title="No tasks yet"
          description="Things to do, with a due date and a reminder if you like. Folders group them."
          newLabel="New task"
          onNew={() => newTask()}
          onNewFolder={() => openEditor({ kind: 'folder', parentId: null })}
        />
      ) : filtering && noneShown && !finding ? (
        <NoMatches
          onClear={() => {
            setQuery('')
            setDay(null)
          }}
        >
          Nothing {view.status === 'done' ? 'completed' : 'open'}
          {day && ` dated ${format(parseISO(day), 'd MMM yyyy')}`}
          {searching && ` matches “${query.trim()}”`}.
        </NoMatches>
      ) : noneShown ? (
        view.status === 'done' ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CircleCheckBigIcon />
              </EmptyMedia>
              <EmptyTitle>Nothing completed yet</EmptyTitle>
              <EmptyDescription>
                Tick a task off and it shows up here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PartyPopperIcon />
              </EmptyMedia>
              <EmptyTitle>All done</EmptyTitle>
              <EmptyDescription>No open tasks left.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        <>
          {/* Phones show the folders view as a grid, but filtered (search,
              day) as a tree. */}
          <div
            ref={treeRef}
            data-view={view.status}
            className={cn(
              grid && folderGrid.classes.tree,
              finding && 'lg:hidden',
            )}
          >
            <TreeDndProvider
              tree={tree}
              shown={shown}
              enabled={
                !filtering &&
                view.layout === 'folders' &&
                view.status === 'open'
              }
              onExpand={(id) => setOpen(id, true)}
            >
              {view.layout === 'folders' ? (
                <TaskTree
                  tree={visible}
                  expanded={expanded}
                  forceOpen={filtering}
                  onToggle={setOpen}
                  onEdit={openEditor}
                  onComplete={complete}
                  cutId={clipboard.cutId}
                />
              ) : (
                <TaskList
                  tasks={flat}
                  status={view.status}
                  pathOf={pathOf}
                  onEdit={openEditor}
                  onComplete={complete}
                  cutId={clipboard.cutId}
                />
              )}
            </TreeDndProvider>
          </div>
          {(grid || finding) && (
            <div
              className={finding ? 'max-lg:hidden' : folderGrid.classes.grid}
              data-view={view.status}
            >
              <TreeDndProvider
                tree={tree}
                shown={shown}
                enabled={false}
                onExpand={noop}
              >
                <TaskExplorer
                  tree={shown}
                  path={explorer.path}
                  onOpen={explorer.open}
                  onUp={explorer.up}
                  onEdit={openEditor}
                  onComplete={complete}
                  cutId={clipboard.cutId}
                />
              </TreeDndProvider>
            </div>
          )}
        </>
      )}

      <EditorDialogs
        tree={tree}
        tasks={data.tasks}
        state={editor}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        onChange={openEditor}
        onComplete={complete}
        onSaved={revealTask}
        onShowInCalendar={(task) =>
          task.dueAt && showInCalendar(todayName(task.dueAt), task.id)
        }
      />
      <GlobalSearch
        open={globalSearch.open}
        onOpenChange={globalSearch.setOpen}
      />
      <CalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        tasks={data.tasks}
        selected={day ? parseISO(day) : undefined}
        onNewTask={(date) => newTask(null, date)}
        onShowDay={(date) => setDay(todayName(date))}
        onOpenCalendar={(date) => showInCalendar(todayName(date))}
      />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <AppFooter />
    </main>
  )
}

function ViewButton({
  active,
  ...props
}: React.ComponentProps<typeof Button> & { active: boolean }) {
  return (
    <Button
      variant={active ? 'secondary' : 'outline'}
      aria-pressed={active}
      {...props}
    />
  )
}

const noop = () => {}

/** How long a ticked-off task stays before it's gone (its fade included). */
const LEAVE_MS = 1300
