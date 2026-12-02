import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { Button } from '@/components/ui/button'
import { AutosaveStatus } from '@/components/autosave-status'
import { DialogFooter } from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Link } from '@/db/schema'
import { useAutosave } from '@/hooks/use-autosave'
import { linkInput } from '@/lib/bookmarks/schemas'
import type { LinkInput } from '@/lib/bookmarks/schemas'
import type { FolderOption } from '@/lib/bookmarks/tree'
import {
  createLink,
  bookmarksTreeQueryOptions,
  updateLink,
} from '@/server/bookmarks.functions'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { FolderSelect } from './folder-select'

// "example.com/page" -> "https://example.com/page"
function withScheme(value: string) {
  const trimmed = value.trim()
  if (!trimmed || /^[a-z][a-z\d+.-]*:/i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export function LinkForm({
  link,
  folderId,
  folderOptions,
  onDone,
}: {
  link?: Link
  folderId: number | null
  folderOptions: Array<FolderOption>
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const form = useForm({
    defaultValues: {
      title: link?.title ?? '',
      url: link?.url ?? '',
      description: link?.description ?? '',
      folderId: link ? link.folderId : folderId,
    },
    validators: { onSubmit: linkInput },
    onSubmit: async () => {
      try {
        await autosave.flush()
        onDone()
      } catch {
        // The error toast is up; keep the form open.
      }
    },
  })

  // Saved as it's typed: a new link is created once its URL is a real one.
  const values = useStore(form.store, (state) => state.values)
  const autosave = useAutosave({
    value: values,
    id: link?.id ?? null,
    what: 'link',
    prepare: (value: LinkInput) => {
      const input = { ...value, url: withScheme(value.url) }
      if (!linkInput.safeParse(input).success) return null
      // Not half a host name ("https://git") while it's still being typed.
      const host = new URL(input.url).hostname
      return host.includes('.') || host === 'localhost' ? input : null
    },
    save: async (data, id) => {
      if (id === null) return (await createLink({ data })).id
      await updateLink({ data: { id, ...data } })
      return id
    },
    onSaved: () => queryClient.invalidateQueries(bookmarksTreeQueryOptions),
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
          name="url"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>URL</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  type="url"
                  autoFocus
                  autoComplete="off"
                  placeholder="https://"
                  value={field.state.value}
                  onBlur={() => {
                    field.handleChange(withScheme(field.state.value))
                    field.handleBlur()
                  }}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            )
          }}
        />
        <form.Field
          name="title"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Title</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                <FieldDescription>
                  Leave empty to use the site's domain.
                </FieldDescription>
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
        <form.Field
          name="description"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Notes</FieldLabel>
                <Textarea
                  ref={descriptionRef}
                  id={field.name}
                  name={field.name}
                  rows={2}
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
      <DialogFooter className="items-center sm:justify-between">
        <AutosaveStatus status={autosave.status} invalid="Needs a full URL" />
        <Button type="submit">Done</Button>
      </DialogFooter>
    </form>
  )
}
