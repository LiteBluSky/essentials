import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { AutosaveStatus } from '@/components/autosave-status'
import { DialogFooter } from '@/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { FolderColorPicker } from '@/components/folder-color-picker'
import type { FolderColor } from '@/lib/folder-colors'
import type { Folder } from '@/db/schema'
import { useAutosave } from '@/hooks/use-autosave'
import { folderInput } from '@/lib/bookmarks/schemas'
import type { FolderInput } from '@/lib/bookmarks/schemas'
import type { FolderOption } from '@/lib/bookmarks/tree'
import {
  createFolder,
  bookmarksTreeQueryOptions,
  updateFolder,
} from '@/server/bookmarks.functions'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { FolderSelect } from './folder-select'

export function FolderForm({
  folder,
  parentId,
  folderOptions,
  onDone,
}: {
  folder?: Folder
  parentId: number | null
  /** Must already exclude `folder` and its descendants. */
  folderOptions: Array<FolderOption>
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const form = useForm({
    defaultValues: {
      name: folder?.name ?? '',
      parentId: folder ? folder.parentId : parentId,
      // Stored as text; the form only ever offers the known keys.
      color: (folder?.color ?? null) as FolderColor | null,
    },
    validators: { onSubmit: folderInput.required({ color: true }) },
    onSubmit: async () => {
      try {
        await autosave.flush()
        onDone()
      } catch {
        // The error toast is up; keep the form open.
      }
    },
  })

  // Saved as it's typed: a new folder is created once it has a name.
  const values = useStore(form.store, (state) => state.values)
  const autosave = useAutosave({
    value: values,
    id: folder?.id ?? null,
    what: 'folder',
    prepare: (value: FolderInput) =>
      folderInput.safeParse(value).success ? value : null,
    save: async (data, id) => {
      if (id === null) return (await createFolder({ data })).id
      await updateFolder({ data: { id, ...data } })
      return id
    },
    onSaved: () => queryClient.invalidateQueries(bookmarksTreeQueryOptions),
  })
  // A new folder, once created, can't go inside itself.
  const createdId = folder ? null : autosave.id()
  const parentOptions = folderOptions.filter((o) => o.id !== createdId)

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
          name="name"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  autoFocus
                  autoComplete="off"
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
          name="parentId"
          children={(field) => (
            <Field>
              <FieldLabel htmlFor={field.name}>Inside</FieldLabel>
              <FolderSelect
                id={field.name}
                value={field.state.value}
                onChange={field.handleChange}
                options={parentOptions}
              />
            </Field>
          )}
        />
        <form.Field
          name="color"
          children={(field) => (
            <Field>
              <FieldLabel id="folder-color">Colour</FieldLabel>
              <FolderColorPicker
                id="folder-color"
                value={field.state.value}
                onChange={field.handleChange}
              />
            </Field>
          )}
        />
      </FieldGroup>
      <DialogFooter className="items-center sm:justify-between">
        <AutosaveStatus status={autosave.status} invalid="Needs a name" />
        <Button type="submit">Done</Button>
      </DialogFooter>
    </form>
  )
}
