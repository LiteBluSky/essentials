import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { useFocusFirst } from '@/components/responsive-dialog'
import { AutosaveFooter } from '@/components/autosave-status'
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
import { toast } from '@/components/ui/toast'
import { pastedFiles } from '@/hooks/use-attachments'
import { useAutosave } from '@/hooks/use-autosave'
import { useImageUpload } from '@/hooks/use-image-upload'
import { fromBase64, uploadImage } from '@/lib/images'
import { hostname } from '@/lib/bookmarks/tree'
import { linkInput } from '@/lib/bookmarks/schemas'
import type { LinkInput } from '@/lib/bookmarks/schemas'
import type { FolderOption } from '@/lib/bookmarks/tree'
import type { LinkDraft } from '@/lib/share'
import {
  createLink,
  bookmarksTreeQueryOptions,
  fetchLinkPreview,
  updateLink,
} from '@/server/bookmarks.functions'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { FolderSelect } from './folder-select'
import { LinkImageField } from './link-image-field'

// "example.com/page" -> "https://example.com/page"
function withScheme(value: string) {
  const trimmed = value.trim()
  if (!trimmed || /^[a-z][a-z\d+.-]*:/i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export function LinkForm({
  link,
  folderId,
  draft,
  folderOptions,
  onDone,
}: {
  link?: Link
  folderId: number | null
  draft?: LinkDraft
  folderOptions: Array<FolderOption>
  onDone: () => void
}) {
  const focusFirst = useFocusFirst(!!link)
  const queryClient = useQueryClient()
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const images = useImageUpload()
  const defaultValues: LinkInput = {
    title: link?.title ?? draft?.title ?? '',
    url: link?.url ?? draft?.url ?? '',
    description: link?.description ?? draft?.description ?? '',
    folderId: link ? link.folderId : folderId,
    image: link?.image ?? null,
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: linkInput },
    onSubmit: async () => {
      try {
        // A picture on its way is part of the link.
        await images.settled()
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
    unsaved: !link && !!draft,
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

  const addImage = async (files: Array<File>) => {
    const file = files.at(0)
    if (!file) return
    const id = await images.upload(file)
    if (id) form.setFieldValue('image', id)
  }

  /** Asks the site for its picture, title and description; what's already
   * written stays. */
  const getPreview = () =>
    images.track(async () => {
      const url = withScheme(form.state.values.url)
      const found = await fetchLinkPreview({ data: { url } })
      const { title, description } = form.state.values
      // A link saved without a title is called after its site.
      if (found.title && (!title.trim() || title === hostname(url))) {
        form.setFieldValue('title', found.title.slice(0, 255))
      }
      if (found.description && !description.trim()) {
        form.setFieldValue('description', found.description.slice(0, 1000))
      }
      if (!found.image) {
        toast.add({ title: `${hostname(url)} has no preview picture` })
        return
      }
      const { type, data } = found.image
      form.setFieldValue(
        'image',
        await uploadImage(new Blob([fromBase64(data)], { type })),
      )
    })

  return (
    <form
      noValidate
      onPaste={(e) => {
        const files = pastedFiles(e)
        if (!files) return
        e.preventDefault()
        void addImage(files)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        void addImage([...e.dataTransfer.files])
      }}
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
                  autoFocus={focusFirst}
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
                <FieldLabel htmlFor={field.name}>Description</FieldLabel>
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
        <form.Field
          name="image"
          children={(field) => (
            <LinkImageField
              image={field.state.value ?? null}
              busy={images.uploading}
              canPreview={
                linkInput.shape.url.safeParse(withScheme(values.url)).success
              }
              onFiles={(files) => void addImage(files)}
              onPreview={() => void getPreview()}
              onClear={() => field.handleChange(null)}
            />
          )}
        />
      </FieldGroup>
      <AutosaveFooter status={autosave.status} invalid="Needs a full URL" />
    </form>
  )
}
