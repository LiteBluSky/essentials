import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { useFocusFirst } from '@/components/responsive-dialog'
import { AutosaveFooter } from '@/components/autosave-status'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Contact } from '@/db/schema'
import { useAutosave } from '@/hooks/use-autosave'
import { contactInput } from '@/lib/contacts/schemas'
import type { ContactInput } from '@/lib/contacts/schemas'
import type { FolderOption } from '@/lib/contacts/tree'
import {
  contactsTreeQueryOptions,
  createContact,
  updateContact,
} from '@/server/contacts.functions'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import { BirthdayInput } from './birthday-input'
import { FolderSelect } from './folder-select'

type TextField = 'name' | 'phone' | 'email' | 'knownFrom'

const TEXT_FIELDS: Array<{
  name: TextField
  label: string
  type?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  autoComplete: string
  placeholder?: string
}> = [
  { name: 'name', label: 'Name', autoComplete: 'off' },
  {
    name: 'phone',
    label: 'Phone',
    type: 'tel',
    inputMode: 'tel',
    autoComplete: 'off',
  },
  {
    name: 'email',
    label: 'Email',
    type: 'email',
    inputMode: 'email',
    autoComplete: 'off',
  },
  {
    name: 'knownFrom',
    label: 'Known from',
    autoComplete: 'off',
    placeholder: 'Work, school, the gym…',
  },
]

export function ContactForm({
  contact,
  folderId,
  folderOptions,
  onDone,
}: {
  contact?: Contact
  folderId: number | null
  folderOptions: Array<FolderOption>
  onDone: (contactId: number) => void
}) {
  const focusFirst = useFocusFirst(!!contact)
  const queryClient = useQueryClient()
  const contextRef = useRef<HTMLTextAreaElement>(null)
  const defaultValues: ContactInput = {
    name: contact?.name ?? '',
    phone: contact?.phone ?? '',
    email: contact?.email ?? '',
    address: contact?.address ?? '',
    knownFrom: contact?.knownFrom ?? '',
    birthday: contact?.birthday ?? '',
    description: contact?.description ?? '',
    folderId: contact ? contact.folderId : folderId,
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: contactInput },
    onSubmit: async () => {
      try {
        const id = await autosave.flush()
        if (id !== null) onDone(id)
      } catch {
        // The error toast is up; keep the form open.
      }
    },
  })

  // Saved as it's typed: a new contact is created once it has a name.
  const values = useStore(form.store, (state) => state.values)
  const check = contactInput.safeParse(values)
  const autosave = useAutosave({
    value: values,
    id: contact?.id ?? null,
    what: 'contact',
    prepare: (value: ContactInput) =>
      contactInput.safeParse(value).success ? value : null,
    save: async (data, id) => {
      if (id === null) return (await createContact({ data })).id
      await updateContact({ data: { id, ...data } })
      return id
    },
    onSaved: () => queryClient.invalidateQueries(contactsTreeQueryOptions),
  })

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
      // Ctrl+Enter closes from any field (it's saved as it's typed).
      onKeyDownCapture={submitOnModEnter(() => void form.handleSubmit())}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        {TEXT_FIELDS.map((spec) => (
          <form.Field
            key={spec.name}
            name={spec.name}
            children={(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{spec.label}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type={spec.type}
                    inputMode={spec.inputMode}
                    autoFocus={focusFirst && spec.name === 'name'}
                    autoComplete={spec.autoComplete}
                    autoCapitalize={spec.name === 'name' ? 'words' : undefined}
                    placeholder={spec.placeholder}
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
        ))}
        <form.Field
          name="birthday"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Birthday</FieldLabel>
                <BirthdayInput
                  id={field.name}
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  invalid={isInvalid}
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
        <form.Field
          name="address"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Address</FieldLabel>
                <Textarea
                  id={field.name}
                  name={field.name}
                  rows={2}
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
          name="description"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>Context</FieldLabel>
                <Textarea
                  ref={contextRef}
                  id={field.name}
                  name={field.name}
                  rows={3}
                  placeholder="Anything worth remembering (@ links to anything)"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                <ReferenceAutocomplete target={contextRef} />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            )
          }}
        />
      </FieldGroup>
      <AutosaveFooter
        status={autosave.status}
        invalid={
          check.error?.issues[0]?.path[0] === 'name'
            ? 'Needs a name'
            : check.error?.issues[0]?.message
        }
      />
    </form>
  )
}
