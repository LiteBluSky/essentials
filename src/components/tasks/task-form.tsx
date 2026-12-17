import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { format, isSameDay } from 'date-fns'
import { XIcon } from 'lucide-react'
import { useRef, useState } from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { Button } from '@/components/ui/button'
import { useFocusFirst } from '@/components/responsive-dialog'
import { AutosaveFooter } from '@/components/autosave-status'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Task } from '@/db/schema'
import { useAutosave } from '@/hooks/use-autosave'
import { taskInput } from '@/lib/tasks/schemas'
import type { TaskInput } from '@/lib/tasks/schemas'
import { DEFAULT_DUE_HOUR, REMIND_OPTIONS, duePresets } from '@/lib/tasks/tree'
import type { FolderOption } from '@/lib/tasks/tree'
import {
  createTask,
  tasksTreeQueryOptions,
  updateTask,
} from '@/server/tasks.functions'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { DatePicker } from './date-picker'
import { FolderSelect } from './folder-select'
import { Hint } from '@/components/hint'

// The form's own fields; the due date (a day + a time) and its reminder are
// kept beside it.
const formInput = taskInput.omit({ dueAt: true, remindMinutes: true })

// Kept short on purpose: type the task, Enter, done. The folder, the due date
// and the description are optional extras (Ctrl+Enter closes from the
// description). Everything is saved as it's typed.
export function TaskForm({
  task,
  folderId,
  date: initialDate,
  folderOptions,
  onDone,
}: {
  task?: Task
  folderId: TaskInput['folderId']
  /** A new task's due day (from the calendar); none when unset. */
  date?: Date
  folderOptions: Array<FolderOption>
  /** Called with the saved task's id. */
  onDone: (id: number) => void
}) {
  const focusFirst = useFocusFirst(!!task)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const queryClient = useQueryClient()
  // Due: a day (none = not due) and an optional time (else 09:00).
  const [dueDay, setDueDay] = useState<Date | null>(
    () => task?.dueAt ?? initialDate ?? null,
  )
  const [dueTime, setDueTime] = useState(() =>
    task?.dueAt ? format(task.dueAt, 'HH:mm') : '',
  )
  // Minutes before the due time to remind (null = no reminder).
  const [remind, setRemind] = useState<number | null>(() =>
    task ? task.remindMinutes : 0,
  )
  const form = useForm({
    defaultValues: {
      title: task?.title ?? '',
      description: task?.description ?? '',
      folderId: task ? task.folderId : folderId,
    },
    validators: { onSubmit: formInput },
    onSubmit: async () => {
      try {
        const id = await autosave.flush()
        if (id !== null) onDone(id)
      } catch {
        // The error toast is up; keep the form open.
      }
    },
  })

  // Saved as it's typed: a new task is created once it has a title.
  const values = useStore(form.store, (state) => state.values)
  const autosave = useAutosave({
    value: {
      ...values,
      dueAt: dueDay ? atTime(dueDay, dueTime) : null,
      remindMinutes: remind,
    },
    id: task?.id ?? null,
    what: 'task',
    prepare: (value: TaskInput) =>
      taskInput.safeParse(value).success ? value : null,
    save: async (data, id) => {
      if (id === null) return (await createTask({ data })).id
      await updateTask({ data: { id, ...data } })
      return id
    },
    onSaved: () => queryClient.invalidateQueries(tasksTreeQueryOptions),
  })

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
      // Ctrl+Enter saves from any field.
      onKeyDownCapture={submitOnModEnter(() => void form.handleSubmit())}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <form.Field
          name="title"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Task</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  autoFocus={focusFirst}
                  autoComplete="off"
                  placeholder="What needs doing?"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            )
          }}
        />
        <form.Field
          name="folderId"
          children={(field) => (
            <Field>
              <FieldLabel htmlFor={field.name}>Folder</FieldLabel>
              <FolderSelect
                id={field.name}
                value={field.state.value}
                onChange={field.handleChange}
                options={folderOptions}
              />
            </Field>
          )}
        />
        <Field>
          <FieldLabel htmlFor="task-due">Due</FieldLabel>
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <DatePicker
                id="task-due"
                value={dueDay}
                onChange={setDueDay}
                placeholder="No due date"
              />
            </div>
            {dueDay && (
              <>
                <Hint label={`Due time (${DEFAULT_DUE_HOUR}:00 when empty)`}>
                  <Input
                    type="time"
                    aria-label="Due time"
                    className="w-28"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                  />
                </Hint>
                <Hint label={'No due date'}>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="No due date"
                    onClick={() => {
                      setDueDay(null)
                      setDueTime('')
                    }}
                  >
                    <XIcon />
                  </Button>
                </Hint>
              </>
            )}
          </div>
          {/* One tap instead of the picker. */}
          <div
            role="group"
            aria-label="Quick due days"
            className="flex flex-wrap gap-1.5"
          >
            {duePresets().map((preset) => {
              const on = dueDay !== null && isSameDay(dueDay, preset.day)
              return (
                <Button
                  key={preset.key}
                  type="button"
                  size="sm"
                  variant={on ? 'secondary' : 'outline'}
                  aria-pressed={on}
                  className="rounded-full max-lg:h-9"
                  onClick={() => setDueDay(preset.day)}
                >
                  {preset.label}
                  <span className="text-muted-foreground">
                    {format(preset.day, 'EEE')}
                  </span>
                </Button>
              )
            })}
          </div>
        </Field>
        {dueDay && (
          <Field>
            <FieldLabel htmlFor="task-remind">Remind</FieldLabel>
            <Select
              items={REMIND_OPTIONS}
              value={remind}
              onValueChange={(value) => setRemind(value)}
            >
              <SelectTrigger id="task-remind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {REMIND_OPTIONS.map((option) => (
                    <SelectItem key={option.label} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        <form.Field
          name="description"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                <Textarea
                  ref={descriptionRef}
                  id={field.name}
                  name={field.name}
                  rows={3}
                  placeholder="Optional details (@ links to anything)"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                <ReferenceAutocomplete target={descriptionRef} />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            )
          }}
        />
      </FieldGroup>
      <AutosaveFooter status={autosave.status} invalid="Needs a title" />
    </form>
  )
}

/** `day` at `time` (`HH:mm`), or at DEFAULT_DUE_HOUR when it's empty. */
function atTime(day: Date, time: string) {
  const [hours, minutes] = time
    ? time.split(':').map(Number)
    : [DEFAULT_DUE_HOUR, 0]
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hours,
    minutes,
  )
}
