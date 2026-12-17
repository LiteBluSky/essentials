import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import {
  ArrowLeftIcon,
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
  ComponentProps,
  ComponentType,
  KeyboardEvent,
  RefObject,
} from 'react'

import { ReferenceAutocomplete } from '@/components/reference-autocomplete'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { AutosaveFooter, AutosaveStatus } from '@/components/autosave-status'
import { DialogClose, usePhone } from '@/components/responsive-dialog'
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
import { revealCaret } from '@/lib/caret'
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
import { cn } from '@/lib/utils'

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

/**
 * Writing a note. On desktop a form in a dialog: title and folder, the
 * toolbar, the text. On phones the whole screen (`DialogContent`'s `full`):
 * a top bar (back, folder, saved, Done), the title and the text with nothing
 * around them, and the toolbar right above the keyboard. Only the text
 * scrolls, so the bars never move.
 */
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

  const phone = usePhone()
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

  // Full screen it looks like a page, so the phone's back button leaves it
  // (saved), not the app's page under it.
  useBlocker({
    disabled: !phone,
    enableBeforeUnload: false,
    shouldBlockFn: ({ action }) => {
      if (action !== 'BACK') return false
      void submit('close')
      return true
    },
  })

  // The keyboard coming up makes the text's box shorter: keep the line being
  // written in view.
  useEffect(() => {
    const el = bodyRef.current
    if (!phone || !el) return
    const observer = new ResizeObserver(() => {
      if (document.activeElement === el) revealCaret(el)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [phone])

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

  const onTitleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter in the title moves on to the note.
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      bodyRef.current?.focus()
    }
  }

  const formProps: ComponentProps<'form'> = {
    noValidate: true,
    onSubmit: (e) => {
      e.preventDefault()
      void submit('view')
    },
    onKeyDown: (e) => {
      // Ctrl+Enter / Ctrl+S: save and show the note.
      const mod = e.ctrlKey || e.metaKey
      if ((mod && e.key === 'Enter') || isShortcut(e, 'editor.save')) {
        e.preventDefault()
        void submit('view')
      }
    },
  }

  const bodyProps: ComponentProps<'textarea'> = {
    ref: bodyRef,
    id: 'body',
    name: 'body',
    placeholder:
      'Write here. Markdown works: **bold**, - lists, - [ ] checkboxes, # headings…',
    onKeyDown: onBodyKeyDown,
    onPaste,
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault()
    },
    onDrop: (e) => {
      const files = [...e.dataTransfer.files]
      if (!files.length) return
      e.preventDefault()
      void addImages(files)
    },
  }

  const inlineTools = (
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
  )
  const blockTools = (
    <>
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
    </>
  )

  if (phone) {
    return (
      <form {...formProps} className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-1 px-2 py-1.5">
          <DialogClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Save and go back"
                className="size-10"
              />
            }
          >
            <ArrowLeftIcon />
          </DialogClose>
          <div className="flex min-w-0 flex-1">
            <form.Field
              name="folderId"
              children={(field) => (
                <FolderSelect
                  compact
                  id={field.name}
                  value={field.state.value}
                  onChange={field.handleChange}
                  options={folderOptions}
                />
              )}
            />
          </div>
          <AutosaveStatus compact status={autosave.status} />
          <Button type="submit" className="ml-1 h-9 px-4">
            Done
          </Button>
        </div>
        <form.Field
          name="title"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <>
                <Input
                  id={field.name}
                  name={field.name}
                  aria-label="Title"
                  autoComplete="off"
                  placeholder="Title"
                  // A new note starts here, keyboard up. An existing one is
                  // shown first: a tap puts the caret where it's needed.
                  autoFocus={!note}
                  enterKeyHint="next"
                  className={cn(
                    BARE_FIELD,
                    'h-auto shrink-0 pt-2 pb-1 text-2xl font-semibold md:text-2xl',
                  )}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onKeyDown={onTitleKeyDown}
                  aria-invalid={isInvalid}
                />
                {isInvalid && (
                  <FieldError
                    className="px-4"
                    errors={field.state.meta.errors}
                  />
                )}
              </>
            )
          }}
        />
        <form.Field
          name="body"
          children={(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <>
                <Textarea
                  {...bodyProps}
                  aria-label="Note"
                  placeholder="Write here…"
                  className={cn(
                    BARE_FIELD,
                    'field-sizing-fixed min-h-0 flex-1 resize-none overscroll-contain py-2 font-mono text-base md:text-base',
                  )}
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur()
                    setFormatAt(null)
                  }}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={isInvalid}
                />
                <ReferenceAutocomplete target={bodyRef} />
                {isInvalid && (
                  <FieldError
                    className="px-4 pb-2"
                    errors={field.state.meta.errors}
                  />
                )}
              </>
            )
          }}
        />
        {/* One row, swiped sideways for the rest; lists come first. */}
        <div className="flex shrink-0 gap-1 overflow-x-auto overscroll-x-contain border-t px-2 py-1 [scrollbar-width:none]">
          {blockTools}
          {inlineTools}
        </div>
      </form>
    )
  }

  return (
    <form {...formProps} className="flex flex-col gap-6">
      <FieldGroup>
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
                    onKeyDown={onTitleKeyDown}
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
                    {inlineTools}
                    {blockTools}
                  </div>
                </div>
                <Textarea
                  {...bodyProps}
                  className="max-h-[55dvh] min-h-[40dvh] font-mono"
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur()
                    setFormatAt(null)
                  }}
                  onChange={(e) => field.handleChange(e.target.value)}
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

/** A field with nothing around it: the phone's editor is all text. */
const BARE_FIELD =
  'rounded-none border-0 bg-transparent px-4 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent'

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
  const phone = usePhone()
  return (
    <Hint label={shortcut ? `${label} (${keyLabel(shortcut)})` : label}>
      <Button
        type="button"
        variant={active ? 'default' : phone ? 'ghost' : 'outline'}
        aria-pressed={active}
        size="icon-sm"
        className="max-lg:size-10"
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
