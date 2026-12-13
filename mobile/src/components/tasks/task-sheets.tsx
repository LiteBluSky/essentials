import { format } from 'date-fns'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

import type { Task } from '@/db/schema'
import { taskInput } from '@/lib/tasks/schemas'
import type { TaskInput } from '@/lib/tasks/schemas'
import {
  DEFAULT_DUE_HOUR,
  REMIND_OPTIONS,
  dueLabel,
  remindLabel,
  taskTone,
} from '@/lib/tasks/tree'
import type { FolderOption, TaskTone } from '@/lib/tasks/tree'
import { ReferenceText } from '~/components/reference'
import { folderOptions } from '~/components/tree'
import { pickDay, pickTime } from '~/ui/date'
import { Select, Sheet } from '~/ui/overlays'
import { Button, Check, Field, Input, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'
import type { Colors } from '~/ui/theme'

/** The colour of a task's tone (`taskTone`): green done, red overdue,
 * yellow due today. */
export function toneColor(tone: TaskTone, c: Colors) {
  return tone === 'done'
    ? c.success
    : tone === 'overdue'
      ? c.destructive
      : tone === 'due'
        ? c.warning
        : c.mutedForeground
}

const when = (date: Date) => format(date, 'EEE d MMM yyyy, HH:mm')

/** A task's details (the web's `TaskView`). */
export function TaskView({
  task,
  path,
  onClose,
  onComplete,
  onEdit,
  onDelete,
}: {
  task: Task | null
  path: Array<string>
  onClose: () => void
  onComplete: (task: Task) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}) {
  const { c } = useTheme()
  if (!task) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const tone = taskTone(task)
  return (
    <Sheet
      open
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" icon="trash-2" onPress={() => onDelete(task)} />
          <Button variant="outline" icon="edit-2" onPress={() => onEdit(task)}>
            Edit
          </Button>
          <Button
            icon={task.completedAt ? 'rotate-ccw' : 'check'}
            onPress={() => onComplete(task)}
          >
            {task.completedAt ? 'Reopen' : 'Complete'}
          </Button>
        </>
      }
    >
      {path.length > 0 && <Text variant="small">{path.join(' / ')}</Text>}
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Check
          checked={task.completedAt !== null}
          color={toneColor(tone, c)}
          onPress={() => onComplete(task)}
        />
        <Text
          variant="title"
          style={[
            { flex: 1, fontSize: 20 },
            task.completedAt ? { textDecorationLine: 'line-through' } : null,
          ]}
          selectable
        >
          {task.title}
        </Text>
      </View>
      {task.description !== '' && <ReferenceText text={task.description} />}
      <View style={{ gap: 4 }}>
        {task.dueAt && (
          <Text variant="muted" style={{ color: toneColor(tone, c) }}>
            Due {when(task.dueAt)}
            {task.completedAt === null && ` · ${remindLabel(task.remindMinutes)}`}
          </Text>
        )}
        <Text variant="small">Created {when(task.createdAt)}</Text>
        {task.completedAt && (
          <Text variant="small">Completed {when(task.completedAt)}</Text>
        )}
      </View>
    </Sheet>
  )
}

export type TaskDraft = {
  /** Editing this one; absent = a new task. */
  task?: Task
  folderId: number | null
  /** A new task due on this day. */
  due?: Date
}

/** New / edit task (the web's task form). */
export function TaskForm(props: ComponentProps<typeof TaskFormSheet>) {
  return props.draft ? <TaskFormSheet {...props} /> : null
}

function TaskFormSheet({
  draft,
  folders,
  onClose,
  onSave,
}: {
  draft: TaskDraft | null
  folders: Array<FolderOption>
  onClose: () => void
  onSave: (input: TaskInput, task?: Task) => Promise<boolean>
}) {
  const task = draft?.task
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [folderId, setFolderId] = useState<number | null>(
    task ? task.folderId : (draft?.folderId ?? null),
  )
  const [dueAt, setDueAt] = useState<Date | null>(() => {
    if (task) return task.dueAt
    const due = draft?.due
    return due
      ? new Date(due.getFullYear(), due.getMonth(), due.getDate(), DEFAULT_DUE_HOUR)
      : null
  })
  const [remind, setRemind] = useState<number | null>(task ? task.remindMinutes : 0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function pickDue() {
    const day = await pickDay(dueAt ?? new Date())
    if (!day) return
    const base = new Date(day)
    if (dueAt) base.setHours(dueAt.getHours(), dueAt.getMinutes())
    else base.setHours(DEFAULT_DUE_HOUR, 0)
    const time = await pickTime(base)
    setDueAt(time ?? base)
  }

  async function save() {
    const parsed = taskInput.safeParse({
      title,
      description,
      folderId,
      dueAt,
      remindMinutes: dueAt ? remind : 0,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the task')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data, draft?.task)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={draft !== null}
      onClose={onClose}
      title={draft?.task ? 'Edit task' : 'New task'}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Task" error={error}>
        <Input
          value={title}
          onChangeText={setTitle}
          autoFocus={!draft?.task}
          placeholder="What needs doing?"
          returnKeyType="done"
          onSubmitEditing={save}
          invalid={!!error}
        />
      </Field>
      <Field label="Folder">
        <Select
          title="Folder"
          value={folderId}
          options={folderOptions(folders)}
          onChange={setFolderId}
        />
      </Field>
      <Field label="Due">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            variant="outline"
            icon="calendar"
            style={{ flex: 1, justifyContent: 'flex-start' }}
            onPress={pickDue}
          >
            {dueAt ? dueLabel(dueAt) : 'No due date'}
          </Button>
          {dueAt && (
            <Button
              variant="ghost"
              size="icon"
              icon="x"
              accessibilityLabel="No due date"
              onPress={() => setDueAt(null)}
            />
          )}
        </View>
      </Field>
      {dueAt && (
        <Field label="Remind">
          <Select
            title="Remind"
            value={remind}
            options={REMIND_OPTIONS}
            onChange={setRemind}
          />
        </Field>
      )}
      <Field label="Description">
        <Input
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Optional"
        />
      </Field>
    </Sheet>
  )
}
