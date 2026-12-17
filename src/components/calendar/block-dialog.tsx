import { useForm, useStore } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Trash2Icon } from 'lucide-react'
import { useState } from 'react'

import { AutosaveStatus } from '@/components/autosave-status'
import { DeleteConfirm } from '@/components/delete-confirm'
import { Hint } from '@/components/hint'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useFocusFirst,
} from '@/components/responsive-dialog'
import { AlertDialog, AlertDialogContent } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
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
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { toast } from '@/components/ui/toast'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { CalendarBlock } from '@/db/schema'
import { useAutosave } from '@/hooks/use-autosave'
import {
  BLOCK_REMIND_OPTIONS,
  DAY_MINUTES,
  blockInput,
  clock,
  duration,
  parseClock,
} from '@/lib/calendar/blocks'
import type { BlockInput } from '@/lib/calendar/blocks'
import { CALENDAR_COLORS, DEFAULT_COLOR } from '@/lib/calendar/colors'
import type { CalendarColor } from '@/lib/calendar/colors'
import { parseDay } from '@/lib/calendar/layout'
import { MOD_LABEL } from '@/lib/shortcuts'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { cn } from '@/lib/utils'
import {
  createBlock,
  deleteBlock,
  updateBlock,
} from '@/server/calendar.functions'

/** What the dialog is doing: a new time block, or editing one. */
export type BlockEditor =
  | { mode: 'new'; day: string; start: number; end: number }
  | { mode: 'edit'; block: CalendarBlock }

// The colour last used for a new block (per browser).
const COLOR_KEY = 'calendar:block-color'

function lastColor(): CalendarColor {
  try {
    const stored = localStorage.getItem(COLOR_KEY)
    if (CALENDAR_COLORS.some((c) => c.key === stored)) {
      return stored as CalendarColor
    }
  } catch {
    // Storage blocked: the default.
  }
  return DEFAULT_COLOR
}

function rememberColor(color: CalendarColor) {
  try {
    localStorage.setItem(COLOR_KEY, color)
  } catch {
    // Not kept; fine.
  }
}

/** A time field's value ("HH:mm"; midnight at the end is "00:00"). */
const timeValue = (minutes: number) => clock(minutes % DAY_MINUTES)

type Values = {
  title: string
  color: CalendarColor
  day: string
  start: string
  end: string
  remindMinutes: number | null
}

/** The form's values as a block, or why they aren't one yet. */
function toInput(value: Values): BlockInput | null {
  const start = parseClock(value.start)
  const endRaw = parseClock(value.end)
  // An end of 00:00 is the day's midnight, at its end.
  const end = endRaw === 0 ? DAY_MINUTES : endRaw
  if (start === null || end === null) return null
  const parsed = blockInput.safeParse({
    title: value.title,
    color: value.color,
    day: value.day,
    startMinute: start,
    endMinute: end,
    remindMinutes: value.remindMinutes,
  })
  return parsed.success ? parsed.data : null
}

export function BlockDialog({
  editor,
  open,
  onOpenChange,
  step,
}: {
  editor: BlockEditor | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The planner's step (minutes): the time fields move by it. */
  step: number
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {editor && (
          <BlockForm
            // A fresh form for each block.
            key={editor.mode === 'edit' ? editor.block.id : 'new'}
            editor={editor}
            step={step}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function BlockForm({
  editor,
  step,
  onDone,
}: {
  editor: BlockEditor
  step: number
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const block = editor.mode === 'edit' ? editor.block : null
  const focusFirst = useFocusFirst(block !== null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const form = useForm({
    defaultValues: {
      title: block?.title ?? '',
      color: (block?.color as CalendarColor | undefined) ?? lastColor(),
      day: block?.day ?? (editor.mode === 'new' ? editor.day : ''),
      start: timeValue(
        block?.startMinute ?? (editor.mode === 'new' ? editor.start : 0),
      ),
      end: timeValue(
        block?.endMinute ?? (editor.mode === 'new' ? editor.end : 0),
      ),
      // A push when it starts, unless changed (null = none).
      remindMinutes: block ? block.remindMinutes : 0,
    } satisfies Values,
    onSubmit: async () => {
      try {
        // Done on a new block adds it even with nothing typed.
        await autosave.flush(true)
        onDone()
      } catch {
        // The error toast is up; keep the form open.
      }
    },
  })

  // Saved as it's typed (or picked); a new block once anything changes.
  const values = useStore(form.store, (state) => state.values)
  const input = toInput(values)
  const autosave = useAutosave({
    value: values,
    id: block?.id ?? null,
    what: 'time block',
    prepare: toInput,
    save: async (value, id) => {
      if (id !== null) {
        await updateBlock({ data: { id, ...value } })
        return id
      }
      const row = await createBlock({ data: value })
      rememberColor(value.color)
      return row.id
    },
    onSaved: () => queryClient.invalidateQueries({ queryKey: ['calendar'] }),
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {block ? 'Edit time block' : 'New time block'}
        </DialogTitle>
        <DialogDescription>
          {values.day && format(parseDay(values.day), 'EEEE d MMMM yyyy')}
          {input && ` · ${duration(input.endMinute - input.startMinute)}`}
        </DialogDescription>
      </DialogHeader>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
        // Ctrl+Enter closes from any field.
        onKeyDownCapture={submitOnModEnter(() => void form.handleSubmit())}
        className="flex flex-col gap-6"
      >
        <FieldGroup>
          <form.Field
            name="title"
            children={(field) => (
              <Field>
                <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  autoFocus={focusFirst}
                  autoComplete="off"
                  placeholder="What’s it for?"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          />
          <div className="grid grid-cols-2 gap-4">
            {(['start', 'end'] as const).map((name) => (
              <form.Field
                key={name}
                name={name}
                children={(field) => {
                  const invalid = name === 'end' && !input && !!values.end
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={`block-${name}`}>
                        {name === 'start' ? 'From' : 'To'}
                      </FieldLabel>
                      <Input
                        id={`block-${name}`}
                        type="time"
                        step={step * 60}
                        aria-invalid={invalid}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                      {invalid && (
                        <FieldError
                          errors={[{ message: 'It ends before it starts' }]}
                        />
                      )}
                    </Field>
                  )
                }}
              />
            ))}
          </div>
          <form.Field
            name="remindMinutes"
            children={(field) => (
              <Field>
                <FieldLabel htmlFor="block-remind">Remind</FieldLabel>
                <Select
                  items={BLOCK_REMIND_OPTIONS}
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value)}
                >
                  <SelectTrigger id="block-remind" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {BLOCK_REMIND_OPTIONS.map((option) => (
                        <SelectItem key={option.label} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
          />
          <form.Field
            name="color"
            children={(field) => (
              <Field>
                <FieldLabel id="block-color">Colour</FieldLabel>
                <ToggleGroup
                  aria-labelledby="block-color"
                  spacing={1}
                  className="grid grid-cols-8"
                  value={[field.state.value]}
                  onValueChange={(value: Array<string>) => {
                    const next = value.at(-1)
                    if (next) field.handleChange(next as CalendarColor)
                  }}
                >
                  {CALENDAR_COLORS.map((color) => (
                    <Hint label={color.label} key={color.key}>
                      <ToggleGroupItem
                        value={color.key}
                        size="sm"
                        aria-label={color.label}
                      >
                        <span
                          className={cn('size-4 rounded-full', color.className)}
                        />
                      </ToggleGroupItem>
                    </Hint>
                  ))}
                </ToggleGroup>
              </Field>
            )}
          />
        </FieldGroup>
        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          {block ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2Icon data-icon="inline-start" />
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <AutosaveStatus status={autosave.status} />
            <Button type="submit">
              Done
              <KbdGroup className="max-lg:hidden">
                <Kbd>{MOD_LABEL}</Kbd>
                <Kbd>Enter</Kbd>
              </KbdGroup>
            </Button>
          </div>
        </DialogFooter>
      </form>
      {block && (
        <DeleteBlockDialog
          block={block}
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          onDeleted={onDone}
        />
      )}
    </>
  )
}

/** "Delete …?" for a time block (`d` confirms, so `d` `d` deletes). */
export function DeleteBlockDialog({
  block,
  open,
  onOpenChange,
  onDeleted,
}: {
  block: CalendarBlock | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted?: () => void
}) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: (id: number) => deleteBlock({ data: { id } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
      onOpenChange(false)
      onDeleted?.()
      toast.add({
        title: block?.title ? `Deleted “${block.title}”` : 'Time block deleted',
        type: 'success',
      })
    },
    onError: (error) =>
      toast.add({
        title: "Couldn't delete",
        description: error.message,
        type: 'error',
      }),
  })
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        {open && block && (
          <DeleteConfirm
            label={block.title}
            pending={remove.isPending}
            onConfirm={() => remove.mutate(block.id)}
          />
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
