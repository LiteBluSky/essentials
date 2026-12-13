/**
 * Tasks (the web app's /tasks): Up next, open / done × folders / list, the
 * folder tree, colours by `taskTone`, details, the form with due + remind.
 */
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import type { Folder, Task } from '@/db/schema'
import {
  ageLabel,
  buildTree,
  childIds,
  dueLabel,
  filterDay,
  filterStatus,
  filterTree,
  flatTasks,
  flattenFolders,
  folderPath,
  taskTone,
  upNext,
  upNextDayLabel,
} from '@/lib/tasks/tree'
import type { FolderNode, TaskStatus } from '@/lib/tasks/tree'
import {
  completeTask,
  createFolder,
  createTask,
  deleteFolder,
  deleteTask,
  moveTreeItem,
  tasksTreeQueryOptions,
  updateFolder,
  updateTask,
} from '@/server/tasks.functions'
import {
  AppScreen,
  SearchBox,
  useHeaderActions,
} from '~/components/app-screen'
import { useConnected } from '~/components/needs-database'
import {
  TaskForm,
  TaskView,
  toneColor,
} from '~/components/tasks/task-sheets'
import type { TaskDraft } from '~/components/tasks/task-sheets'
import {
  FolderSheet,
  FolderTree,
  ItemRow,
  confirmDelete,
  folderMenuItems,
  stepMove,
  useExpanded,
} from '~/components/tree'
import { useOpenTarget } from '~/lib/open'
import { useAction } from '~/lib/use-action'
import { fromDayKey } from '~/ui/date'
import { useMenu, useToast } from '~/ui/overlays'
import {
  Badge,
  Button,
  Check,
  Empty,
  Segmented,
  SectionTitle,
  Spinner,
  Text,
} from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['tasks', 'tree']

export default function TasksScreen() {
  return (
    <AppScreen>
      <Tasks />
    </AppScreen>
  )
}
function Tasks() {
  const { c } = useTheme()
  const connected = useConnected()
  const openMenu = useMenu()
  const toast = useToast()
  const params = useLocalSearchParams<{ day?: string }>()
  const query = useQuery({ ...tasksTreeQueryOptions, enabled: connected })
  const { expanded, toggle, open: openFolders } = useExpanded('tasks')
  const [status, setStatus] = useState<TaskStatus>('open')
  const [view, setView] = useState<'folders' | 'list'>('folders')
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [folderSheet, setFolderSheet] = useState<{
    folder: Folder | null
    parentId: number | null
  } | null>(null)
  const day = params.day && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : null

  const tree = useMemo(
    () => (query.data ? buildTree(query.data.folders, query.data.tasks) : null),
    [query.data],
  )
  const shown = useMemo(() => {
    if (!tree) return null
    let next = filterStatus(tree, status)
    if (day) next = filterDay(next, day)
    return filterTree(next, search)
  }, [tree, status, day, search])
  const folders = useMemo(() => (tree ? flattenFolders(tree) : []), [tree])
  const next = useMemo(
    () => (query.data ? upNext(query.data.tasks) : null),
    [query.data],
  )
  const viewed = query.data?.tasks.find((t) => t.id === viewing) ?? null

  const save = useAction(
    async (input: Parameters<typeof createTask>[0]['data'], task?: Task) => {
      if (task) await updateTask({ data: { ...input, id: task.id } })
      else {
        await createTask({ data: input })
        if (input.folderId !== null) openFolders([input.folderId])
        toast({ title: 'Task added', type: 'success' })
      }
      return true
    },
    { invalidate: [KEY], failure: "Couldn't save the task" },
  )
  const complete = useAction(
    async (task: Task) => {
      const done = task.completedAt === null
      await completeTask({ data: { id: task.id, done } })
      if (done) {
        toast({
          title: 'Done',
          description: task.title,
          type: 'success',
          action: {
            label: 'Undo',
            onPress: () =>
              void completeTask({ data: { id: task.id, done: false } }).then(() =>
                query.refetch(),
              ),
          },
        })
      }
    },
    { invalidate: [KEY] },
  )
  const remove = useAction(
    async (task: Task) => {
      await deleteTask({ data: { id: task.id } })
      setViewing(null)
    },
    { invalidate: [KEY], failure: "Couldn't delete it" },
  )
  const saveFolder = useAction(
    async (
      input: { name: string; parentId: number | null },
      folder: Folder | null,
    ) => {
      if (folder) await updateFolder({ data: { ...input, id: folder.id } })
      else await createFolder({ data: input })
      if (input.parentId !== null) openFolders([input.parentId])
    },
    { invalidate: [KEY], failure: "Couldn't save the folder" },
  )
  const removeFolder = useAction(
    async (id: number) => {
      await deleteFolder({ data: { id } })
    },
    { invalidate: [KEY] },
  )
  const move = useAction(
    async (input: Parameters<typeof moveTreeItem>[0]['data']) => {
      await moveTreeItem({ data: input })
    },
    { invalidate: [KEY], failure: "Couldn't move it" },
  )

  useHeaderActions([
    {
      icon: 'folder-plus',
      label: 'New folder',
      onPress: () => setFolderSheet({ folder: null, parentId: null }),
    },
    { icon: 'plus', label: 'New task', onPress: () => setDraft({ folderId: null }) },
  ])

  useOpenTarget(
    'tasks',
    (target) => {
      if (target.kind === 'item') {
        const task = query.data?.tasks.find((t) => t.id === target.id)
        if (task?.completedAt) setStatus('done')
        setViewing(target.id)
      } else if (tree) {
        setSearch('')
        setView('folders')
        const path: Array<number> = []
        let current: number | null = target.id
        while (current !== null) {
          path.push(current)
          current =
            query.data?.folders.find((f) => f.id === current)?.parentId ?? null
        }
        openFolders(path)
      }
    },
    !!query.data,
  )

  function taskMenu(task: Task) {
    const inFolders = view === 'folders' && status === 'open' && !search && tree
    const siblings = inFolders ? childIds(tree, 'task', task.folderId) : []
    const up = stepMove(siblings, task.id, -1)
    const down = stepMove(siblings, task.id, 1)
    openMenu({
      title: task.title,
      items: [
        { label: 'Open', icon: 'eye', onPress: () => setViewing(task.id) },
        {
          label: task.completedAt ? 'Reopen' : 'Complete',
          icon: task.completedAt ? 'rotate-ccw' : 'check',
          onPress: () => void complete.run(task),
        },
        {
          label: 'Edit / move',
          icon: 'edit-2',
          onPress: () => setDraft({ task, folderId: task.folderId }),
        },
        ...(up !== null
          ? [
              {
                label: 'Move up',
                icon: 'arrow-up' as const,
                onPress: () =>
                  void move.run({
                    kind: 'task',
                    id: task.id,
                    parentId: task.folderId,
                    index: up,
                  }),
              },
            ]
          : []),
        ...(down !== null
          ? [
              {
                label: 'Move down',
                icon: 'arrow-down' as const,
                onPress: () =>
                  void move.run({
                    kind: 'task',
                    id: task.id,
                    parentId: task.folderId,
                    index: down,
                  }),
              },
            ]
          : []),
        {
          label: 'Delete',
          icon: 'trash-2',
          destructive: true,
          onPress: () => askDelete(task),
        },
      ],
    })
  }

  function askDelete(task: Task) {
    confirmDelete(`Delete "${task.title}"?`, 'This can’t be undone.', () =>
      remove.run(task),
    )
  }

  function folderMenu(node: FolderNode) {
    const siblings = tree ? childIds(tree, 'folder', node.folder.parentId) : []
    const up = stepMove(siblings, node.folder.id, -1)
    const down = stepMove(siblings, node.folder.id, 1)
    const moveTo = (index: number) =>
      void move.run({
        kind: 'folder',
        id: node.folder.id,
        parentId: node.folder.parentId,
        index,
      })
    openMenu({
      title: node.folder.name,
      items: folderMenuItems({
        newItemLabel: 'New task here',
        onNewItem: () => setDraft({ folderId: node.folder.id }),
        onNewFolder: () =>
          setFolderSheet({ folder: null, parentId: node.folder.id }),
        onEdit: () => setFolderSheet({ folder: node.folder, parentId: null }),
        onMoveUp: up !== null ? () => moveTo(up) : undefined,
        onMoveDown: down !== null ? () => moveTo(down) : undefined,
        onDelete: () =>
          confirmDelete(
            `Delete "${node.folder.name}"?`,
            `Its subfolders and ${node.taskCount} task${node.taskCount === 1 ? '' : 's'} go too.`,
            () => removeFolder.run(node.folder.id),
          ),
      }),
    })
  }

  const renderTask = (task: Task, depth: number) => {
    const tone = taskTone(task)
    const color = toneColor(tone, c)
    return (
      <ItemRow
        depth={depth}
        left={
          <Check
            checked={task.completedAt !== null}
            color={color}
            onPress={() => void complete.run(task)}
          />
        }
        title={
          <Text
            numberOfLines={1}
            style={
              task.completedAt
                ? { textDecorationLine: 'line-through', color: c.mutedForeground }
                : undefined
            }
          >
            {task.title}
          </Text>
        }
        right={
          task.completedAt === null ? (
            <Text variant="small" style={{ color }}>
              {task.dueAt ? dueLabel(task.dueAt) : ageLabel(task)}
            </Text>
          ) : undefined
        }
        onPress={() => setViewing(task.id)}
        onMenu={() => taskMenu(task)}
      />
    )
  }

  if (!shown || !tree) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  const header = (
    <View style={{ padding: 12, gap: 10 }}>
      {status === 'open' && !search && !day && next && (
        <View>
          <SectionTitle>Up next · {upNextDayLabel(next.day)}</SectionTitle>
          {next.tasks.slice(0, 9).map((task) => (
            <View key={task.id} style={{ marginLeft: -34 }}>
              {renderTask(task, 0)}
            </View>
          ))}
        </View>
      )}
      <SearchBox value={search} onChange={setSearch} placeholder="Search tasks" />
      {day && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Badge>{upNextDayLabel(day)} · {fromDayKey(day).toDateString()}</Badge>
          <Button
            variant="ghost"
            size="sm"
            icon="x"
            onPress={() => router.setParams({ day: undefined })}
          >
            Show all days
          </Button>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Segmented<TaskStatus>
            value={status}
            onChange={setStatus}
            options={[
              { value: 'open', label: 'Open', icon: 'circle' },
              { value: 'done', label: 'Done', icon: 'check-circle' },
            ]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Segmented<'folders' | 'list'>
            value={view}
            onChange={setView}
            options={[
              { value: 'folders', label: 'Folders', icon: 'folder' },
              { value: 'list', label: 'List', icon: 'list' },
            ]}
          />
        </View>
      </View>
    </View>
  )

  const empty = (
    <Empty
      icon="check-square"
      title={search || day ? 'Nothing matches' : status === 'done' ? 'Nothing done this week' : 'Nothing to do'}
      description={status === 'open' && !search ? 'Tap + to add a task.' : undefined}
    />
  )

  return (
    <>
      {view === 'folders' ? (
        <FolderTree
          folders={shown.folders}
          items={shown.tasks}
          itemsOf={(node) => node.tasks}
          countOf={(node) => node.taskCount}
          expanded={expanded}
          forceOpen={search !== '' || day !== null}
          onToggle={toggle}
          onFolderMenu={folderMenu}
          renderItem={renderTask}
          header={header}
          empty={shown.folders.length === 0 && shown.tasks.length === 0 ? empty : undefined}
        />
      ) : (
        <FolderTree<FolderNode, Task>
          folders={[]}
          items={flatTasks(shown, status)}
          itemsOf={() => []}
          countOf={() => 0}
          expanded={expanded}
          onToggle={toggle}
          onFolderMenu={folderMenu}
          renderItem={(task) => renderTask(task, 0)}
          header={header}
          empty={empty}
        />
      )}
      <TaskView
        task={viewed}
        path={viewed ? folderPath(tree, viewed.folderId) : []}
        onClose={() => setViewing(null)}
        onComplete={(task) => void complete.run(task)}
        onEdit={(task) => {
          setViewing(null)
          setDraft({ task, folderId: task.folderId })
        }}
        onDelete={askDelete}
      />
      <TaskForm
        draft={draft}
        folders={folders}
        onClose={() => setDraft(null)}
        onSave={async (input, task) => (await save.run(input, task)) === true}
      />
      <FolderSheet
        open={folderSheet !== null}
        onClose={() => setFolderSheet(null)}
        folder={folderSheet?.folder ?? null}
        parentId={folderSheet?.parentId ?? null}
        options={tree ? flattenFolders(tree, folderSheet?.folder?.id) : []}
        onSave={async (input) => {
          await saveFolder.run(input, folderSheet?.folder ?? null)
        }}
      />
    </>
  )
}
