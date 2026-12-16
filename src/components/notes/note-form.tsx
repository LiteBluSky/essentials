import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import {
  BoldIcon,
  CodeIcon,
  Heading2Icon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  StrikethroughIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type {
  ClipboardEvent,
  ComponentType,
  KeyboardEvent,
  RefObject,
} from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { AutosaveFooter } from '@/components/autosave-status'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import type { Note } from '@/db/schema'
import { pastedFiles } from '@/hooks/use-attachments'
import { useImageUpload } from '@/hooks/use-image-upload'
import { imageUrl, uploadImage } from '@/lib/images'
import type { NoteDraft } from '@/lib/share'
import {
  applyEdit,
  continueList,
  indentLines,
  insertImage,
  insertLink,
  lineContent,
  pictureAddress,
  toggleLines,
  toggleWrap,
} from '@/lib/notes/markdown-edit'
import type { Edit, LineStyle } from '@/lib/notes/markdown-edit'
import { noteInput } from '@/lib/notes/schemas'
import type { NoteInput } from '@/lib/notes/schemas'
import { isShortcut, useShortcutLabels } from '@/lib/shortcuts'
import type { ShortcutId } from '@/lib/shortcuts'
import { isNoteEmpty } from '@/lib/notes/tree'
import type { FolderOption } from '@/lib/notes/tree'
import { useAutosave } from '@/hooks/use-autosave'
import {
  createNote,
  deleteNote,
  notesTreeQueryOptions,
  updateNote,
} from '@/server/notes.functions'
import { FolderSelect } from './folder-select'
import { Hint } from '@/components/hint'

/** What to do once the note is saved: show its preview, or close. */
export type AfterSave = 'view' | 'close'

type Sel = { value: string; start: number; end: number }

const TOOLBAR: Array<{
  label: string
  /** Its shortcut while writing (lib/shortcuts.ts). */
  shortcut?: ShortcutId
  icon: typeof BoldIcon
  edit: (sel: Sel) => Edit
}> = [
  {
    label: 'Bold',
    shortcut: 'editor.bold',
    icon: BoldIcon,
    edit: (s) => toggleWrap(s, '**'),
  },
  {
    label: 'Italic',
    shortcut: 'editor.italic',
    icon: ItalicIcon,
    edit: (s) => toggleWrap(s, '_'),
  },
  {
    label: 'Strikethrough',
    icon: StrikethroughIcon,
    edit: (s) => toggleWrap(s, '~~'),
  },
  { label: 'Code', icon: CodeIcon, edit: (s) => toggleWrap(s, '`') },
  {
    label: 'Link',
    shortcut: 'editor.link',
    icon: LinkIcon,
    edit: insertLink,
  },
]

const LINE_TOOLS: Array<{
  label: string
  icon: typeof BoldIcon
  style: LineStyle
}> = [
  { label: 'Heading', icon: Heading2Icon, style: 'heading' },
  { label: 'Bullet list', icon: ListIcon, style: 'bullet' },
  { label: 'Numbered list', icon: ListOrderedIcon, style: 'number' },
  { label: 'Checklist', icon: ListChecksIcon, style: 'task' },
  { label: 'Quote', icon: QuoteIcon, style: 'quote' },
]

/** Every toolbar option in order, for Ctrl+M's format mode. Inline styles
 * wrap the selection, or else the caret's line. */
const FORMATS: Array<{
  label: string
  /** null = Image: opens the file picker. */
  edit: ((sel: Sel) => Edit) | null
}> = [
  ...TOOLBAR.map((tool) => ({
    label: tool.label,
    edit: (sel: Sel) => tool.edit(lineContent(sel)),
  })),
  ...LINE_TOOLS.map((tool) => ({
    label: tool.label,
    edit: (sel: Sel) => toggleLines(sel, tool.style),
  })),
  { label: 'Image', edit: null },
]

export function NoteForm({
  note,
  folderId,
  draft,
  folderOptions,
  closeRef,
  onDone,
}: {
  note?: Note
  folderId: number | null
  draft?: NoteDraft
  folderOptions: Array<FolderOption>
  /** Set to a "save, then close" handler, used when the dialog is dismissed. */
  closeRef: RefObject<(() => Promise<void>) | null>
  /** `id` is null when a new note was left empty (nothing saved). */
  onDone: (then: AfterSave, id: number | null) => void
}) {
  const queryClient = useQueryClient()
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const afterSave = useRef<AfterSave>('view')

  const keyLabel = useShortcutLabels()
  const form = useForm({
    defaultValues: {
      title: note?.title ?? draft?.title ?? '',
      body: note?.body ?? draft?.body ?? '',
      folderId: note ? note.folderId : folderId,
    },
    validators: { onSubmit: noteInput },
    onSubmit: async ({ value }) => {
      let id: number | null
      try {
        id = await autosave.flush()
      } catch {
        return // The error toast is up; keep the form open.
      }
      // Emptied again after it was created here: a blank note isn't kept.
      if (!note && id !== null && isNoteEmpty(value)) {
        await deleteNote({ data: { id } })
        await queryClient.invalidateQueries(notesTreeQueryOptions)
        id = null
      }
      onDone(afterSave.current, id)
    },
  })

  // Saved as it's typed: a new note is created once it has any text.
  const values = useStore(form.store, (state) => state.values)
  const autosave = useAutosave({
    value: values,
    id: note?.id ?? null,
    what: 'note',
    unsaved: !note && !!draft,
    prepare: (value: NoteInput, id) => {
      if (id === null && isNoteEmpty(value)) return null
      return noteInput.safeParse(value).success ? value : null
    },
    save: async (value, id) => {
      if (id === null) return (await createNote({ data: value })).id
      await updateNote({ data: { id, ...value } })
      return id
    },
    onSaved: () => queryClient.invalidateQueries(notesTreeQueryOptions),
  })

  const images = useImageUpload()

  const submit = async (then: AfterSave) => {
    afterSave.current = then
    // Pictures on their way are part of the note.
    await images.settled()
    return form.handleSubmit()
  }
  useEffect(() => {
    closeRef.current = () => submit('close')
    return () => {
      closeRef.current = null
    }
  })

  // Ctrl+M: pick a toolbar option with h/l, Enter applies it to the line.
  // The index of the highlighted option, null when not choosing.
  const [formatAt, setFormatAt] = useState<number | null>(null)
  const lastFormat = useRef(0)

  const runEdit = (make: (sel: Sel) => Edit | null) => {
    const el = bodyRef.current
    if (!el) return false
    const edit = make({
      value: el.value,
      start: el.selectionStart,
      end: el.selectionEnd,
    })
    if (!edit) return false
    applyEdit(el, edit)
    return true
  }

  // Pictures picked, pasted or dropped on the text: compressed, stored, then
  // put at the caret.
  const pickerRef = useRef<HTMLInputElement>(null)
  const addImages = (files: Array<File>) =>
    images.track(async () => {
      const pictures = files.filter((file) => file.type.startsWith('image/'))
      if (!pictures.length) throw new Error('Only pictures can go in a note')
      for (const [i, file] of pictures.entries()) {
        const url = imageUrl(await uploadImage(file))
        const name = file.name.replace(/\.[^.]*$/, '')
        runEdit((sel) => insertImage(sel, name, url, i > 0))
      }
    })

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = pastedFiles(e)
    if (files) {
      e.preventDefault()
      void addImages(files)
      return
    }
    // A picture's address shows the picture, unless it's going into a
    // link's or picture's own (…).
    const url = pictureAddress(e.clipboardData.getData('text/plain'))
    const el = e.currentTarget
    if (!url || el.value[el.selectionStart - 1] === '(') return
    e.preventDefault()
    runEdit((sel) => insertImage(sel, '', url))
  }

  const onFormatKeyDown = (
    e: KeyboardEvent<HTMLTextAreaElement>,
    at: number,
  ) => {
    const mod = e.ctrlKey || e.metaKey
    if (isShortcut(e, 'editor.format')) {
      e.preventDefault()
      setFormatAt(null)
      return
    }
    // Other shortcuts (Ctrl+S...) leave the mode and do their usual thing.
    if (mod || e.altKey) {
      setFormatAt(null)
      return
    }
    // Everything else is a format-mode key: nothing gets typed.
    e.preventDefault()
    const last = FORMATS.length - 1
    switch (e.key) {
      case 'h':
      case 'ArrowLeft':
        setFormatAt(at === 0 ? last : at - 1)
        break
      case 'l':
      case 'ArrowRight':
        setFormatAt(at === last ? 0 : at + 1)
        break
      case '0':
      case '^':
        setFormatAt(0)
        break
      case '$':
        setFormatAt(last)
        break
      case 'Enter':
      case ' ':
        lastFormat.current = at
        setFormatAt(null)
        applyFormat(at)
        break
      case 'Escape':
        // Leave the mode, don't close (and save) the dialog.
        e.stopPropagation()
        setFormatAt(null)
        break
    }
  }

  const applyFormat = (at: number) => {
    const { edit } = FORMATS[at]
    if (edit) runEdit(edit)
    else pickerRef.current?.click()
  }

  const onBodyKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (formatAt !== null) return onFormatKeyDown(e, formatAt)
    const mod = e.ctrlKey || e.metaKey
    // The editor's own shortcuts (they can be changed: lib/shortcuts.ts).
    if (isShortcut(e, 'editor.format')) {
      e.preventDefault()
      setFormatAt(lastFormat.current)
      return
    }
    const tool = TOOLBAR.find((t) => t.shortcut && isShortcut(e, t.shortcut))
    if (tool) {
      e.preventDefault()
      runEdit(tool.edit)
      return
    }
    if (mod && !e.altKey && !e.shiftKey) return
    if (e.key === 'Enter' && !mod && !e.shiftKey && !e.altKey) {
      if (runEdit(continueList)) e.preventDefault()
      return
    }
    if (e.key === 'Tab' && !mod && !e.altKey) {
      e.preventDefault()
      runEdit((sel) => indentLines(sel, e.shiftKey))
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void submit('view')
      }}
      onKeyDown={(e) => {
        // Ctrl+Enter / Ctrl+S: save and show the note.
        const mod = e.ctrlKey || e.metaKey
        if ((mod && e.key === 'Enter') || isShortcut(e, 'editor.save')) {
          e.preventDefault()
          void submit('view')
        }
      }}
      className="flex min-h-0 flex-col gap-6"
    >
      <FieldGroup className="min-h-0">
        <div className="grid gap-4 sm:grid-cols-[1fr_16rem]">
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
                    placeholder="Optional"
                    autoFocus
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter in the title moves on to the note.
                      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                        e.preventDefault()
                        bodyRef.current?.focus()
                      }
                    }}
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
        </div>
        <form.Field
          name="body"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={isInvalid}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FieldLabel htmlFor={field.name}>Note</FieldLabel>
                  <div className="flex flex-wrap gap-1">
                    <ButtonGroup aria-label="Text formatting">
                      {TOOLBAR.map((tool, i) => (
                        <ToolButton
                          key={tool.label}
                          label={tool.label}
                          shortcut={tool.shortcut}
                          icon={tool.icon}
                          active={formatAt === i}
                          onClick={() => {
                            setFormatAt(null)
                            runEdit(tool.edit)
                          }}
                        />
                      ))}
                    </ButtonGroup>
                    <ButtonGroup aria-label="Lists and blocks">
                      {LINE_TOOLS.map((tool, i) => (
                        <ToolButton
                          key={tool.label}
                          label={tool.label}
                          icon={tool.icon}
                          active={formatAt === TOOLBAR.length + i}
                          onClick={() => {
                            setFormatAt(null)
                            runEdit((sel) => toggleLines(sel, tool.style))
                          }}
                        />
                      ))}
                      <ToolButton
                        label="Image"
                        icon={images.uploading ? Spinner : ImageIcon}
                        active={formatAt === FORMATS.length - 1}
                        onClick={() => {
                          setFormatAt(null)
                          pickerRef.current?.click()
                        }}
                      />
                    </ButtonGroup>
                    <input
                      ref={pickerRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        const files = [...(e.target.files ?? [])]
                        e.target.value = ''
                        if (files.length) void addImages(files)
                      }}
                    />
                  </div>
                </div>
                <Textarea
                  ref={bodyRef}
                  id={field.name}
                  name={field.name}
                  placeholder="Write here. Markdown works: **bold**, - lists, - [ ] checkboxes, # headings…"
                  className="max-h-[55dvh] min-h-[40dvh] font-mono"
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur()
                    setFormatAt(null)
                  }}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onKeyDown={onBodyKeyDown}
                  onPaste={onPaste}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files'))
                      e.preventDefault()
                  }}
                  onDrop={(e) => {
                    const files = [...e.dataTransfer.files]
                    if (!files.length) return
                    e.preventDefault()
                    void addImages(files)
                  }}
                  aria-invalid={isInvalid}
                />
                <ReferenceAutocomplete target={bodyRef} />
                <FieldDescription className="max-lg:hidden" aria-live="polite">
                  {formatAt === null ? (
                    <>
                      Lists continue on Enter, Tab indents,{' '}
                      {keyLabel('editor.format')} formats the line. Paste or
                      drop pictures. Saved as you type.
                    </>
                  ) : (
                    <>
                      Format the line ({FORMATS[formatAt].label}): <Kbd>h</Kbd>{' '}
                      <Kbd>l</Kbd> to choose, <Kbd>Enter</Kbd> to apply,{' '}
                      <Kbd>Esc</Kbd> to cancel.
                    </>
                  )}
                </FieldDescription>
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            )
          }}
        />
      </FieldGroup>
      <AutosaveFooter status={autosave.status} invalid="Saves as you type" />
    </form>
  )
}

function ToolButton({
  label,
  shortcut,
  icon: Icon,
  active,
  onClick,
}: {
  label: string
  shortcut?: ShortcutId
  icon: ComponentType
  /** Highlighted while choosing a format with Ctrl+M. */
  active?: boolean
  onClick: () => void
}) {
  const keyLabel = useShortcutLabels()
  return (
    <Hint label={shortcut ? `${label} (${keyLabel(shortcut)})` : label}>
      <Button
        type="button"
        variant={active ? 'default' : 'outline'}
        aria-pressed={active}
        size="icon-sm"
        aria-label={label}
        // Keep the textarea's selection: don't take focus on press.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
      >
        <Icon />
      </Button>
    </Hint>
  )
}
