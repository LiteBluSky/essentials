import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRecordView } from '@/stores/recents'
import {
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  FileDownIcon,
  FileTextIcon,
  PencilIcon,
  PrinterIcon,
  Trash2Icon,
} from 'lucide-react'
import { useRef } from 'react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/responsive-dialog'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { toast } from '@/components/ui/toast'
import { useConfirmKey } from '@/hooks/use-confirm-key'
import { MOD_LABEL, shortcutKey } from '@/lib/shortcuts'
import type { Note } from '@/db/schema'
import { toggleTaskAt } from '@/lib/notes/markdown-edit'
import { flattenFolders, folderPath, noteLabel } from '@/lib/notes/tree'
import type { FolderNode, Tree } from '@/lib/notes/tree'
import { cn } from '@/lib/utils'
import {
  deleteFolder,
  deleteNote,
  notesBinQueryOptions,
  notesTreeQueryOptions,
  updateNote,
} from '@/server/notes.functions'
import type { EditorState, OpenEditor } from './editor'
import { FolderForm } from './folder-form'
import { Markdown } from './markdown'
import { NoteForm } from './note-form'
import { downloadMarkdown, downloadPdf } from './note-download'
import { usePrintNote } from './note-print'
import { EditPrompt, ShortcutKey } from '@/components/shortcut-key'

// `state` is kept around after closing (only `open` flips) so the dialog
// content doesn't blank out during its exit animation.
export function EditorDialogs({
  tree,
  notes,
  state,
  open,
  onOpenChange,
  onChange,
}: {
  tree: Tree
  notes: Array<Note>
  state: EditorState | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Switch what the dialog shows (preview ⇄ edit, delete confirm). */
  onChange: OpenEditor
}) {
  const close = () => onOpenChange(false)
  // Set by the note form: saves (if needed) before the dialog closes.
  const saveAndClose = useRef<(() => Promise<void>) | null>(null)
  const isNote = state?.kind === 'note'
  const isForm = isNote || state?.kind === 'folder'
  const isDelete =
    state?.kind === 'delete-note' || state?.kind === 'delete-folder'
  const viewing = state?.kind === 'note' && state.mode === 'view'
  const viewed =
    state?.kind === 'note' && state.mode === 'view'
      ? notes.find((n) => n.id === state.noteId)
      : undefined
  // Shown: one of the global search's recents.
  useRecordView(
    open && viewed
      ? {
          app: 'notes',
          kind: 'item',
          id: viewed.id,
          label: noteLabel(viewed),
          path: folderPath(tree, viewed.folderId).join(' / '),
        }
      : null,
  )

  return (
    <>
      <Dialog
        open={open && isForm}
        onOpenChange={(next) => {
          // Esc / click outside while writing saves instead of discarding.
          if (!next && saveAndClose.current) void saveAndClose.current()
          else onOpenChange(next)
        }}
      >
        <DialogContent
          // Phones: writing takes the whole screen (note-form.tsx).
          full={isNote && state.mode === 'edit'}
          className={cn(
            isNote && 'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl',
            // The preview: header and buttons stay put, the note scrolls.
            viewing && 'flex flex-col overflow-hidden',
          )}
        >
          {state?.kind === 'note' && state.mode === 'view' && (
            <NoteView
              note={viewed}
              path={viewed ? folderPath(tree, viewed.folderId) : []}
              onEdit={(note) =>
                onChange({
                  kind: 'note',
                  mode: 'edit',
                  note,
                  folderId: note.folderId,
                })
              }
              onDelete={(note) => onChange({ kind: 'delete-note', note })}
            />
          )}
          {state?.kind === 'note' && state.mode === 'edit' && (
            <>
              <DialogHeader className="max-lg:sr-only">
                <DialogTitle>
                  {state.note ? 'Edit note' : 'New note'}
                </DialogTitle>
              </DialogHeader>
              <NoteForm
                // Fresh form state for each note.
                key={state.note?.id ?? 'new'}
                note={state.note}
                folderId={state.folderId}
                draft={state.draft}
                folderOptions={flattenFolders(tree)}
                closeRef={saveAndClose}
                onDone={(then, id) => {
                  if (then === 'view' && id !== null) {
                    onChange({ kind: 'note', mode: 'view', noteId: id })
                  } else close()
                }}
              />
            </>
          )}
          {state?.kind === 'folder' && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {state.folder ? 'Edit folder' : 'New folder'}
                </DialogTitle>
              </DialogHeader>
              <FolderForm
                folder={state.folder}
                parentId={state.parentId}
                folderOptions={flattenFolders(tree, state.folder?.id)}
                onDone={close}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={open && isDelete} onOpenChange={onOpenChange}>
        <AlertDialogContent>
          {isDelete && <DeleteConfirm state={state} onDone={close} />}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const edited = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

// The note's preview: title large, a gap, then the rendered markdown. Task
// boxes can be ticked right here. `e` edits, `d` deletes; Download saves it
// as .md or .pdf, Ctrl+P prints it.
// How far j / k scroll the preview (held keys repeat).
const SCROLL_STEP = 60

function NoteView({
  note,
  path,
  onEdit,
  onDelete,
}: {
  note: Note | undefined
  path: Array<string>
  onEdit: (note: Note) => void
  onDelete: (note: Note) => void
}) {
  const queryClient = useQueryClient()
  const { queryKey } = notesTreeQueryOptions
  const [printNote, printElement] = usePrintNote()
  const toggleTask = useMutation({
    mutationFn: (next: Note) =>
      updateNote({
        data: {
          id: next.id,
          title: next.title,
          body: next.body,
          folderId: next.folderId,
        },
      }),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      if (previous) {
        queryClient.setQueryData(queryKey, {
          ...previous,
          notes: previous.notes.map((n) => (n.id === next.id ? next : n)),
        })
      }
      return { previous }
    },
    onError: (error, _next, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKey, context.previous)
      toast.add({
        title: "Couldn't update the checklist",
        description: error.message,
        type: 'error',
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })

  if (!note) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Note not found</EmptyTitle>
          <EmptyDescription>It may have been deleted.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(note.body)
      toast.add({ title: 'Text copied', type: 'success' })
    } catch {
      toast.add({ title: "Couldn't copy text", type: 'error' })
    }
  }

  const save = async (what: string, download: () => Promise<void>) => {
    try {
      await download()
    } catch (error) {
      toast.add({
        title: `Couldn't create the ${what}`,
        description: error instanceof Error ? error.message : undefined,
        type: 'error',
      })
    }
  }

  return (
    <div
      className="flex min-h-0 flex-col gap-6"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
          e.preventDefault()
          void printNote(note, path)
          return
        }
        // A picture shown full size (a dialog over this one) has its own keys.
        if (!e.currentTarget.contains(e.target as Node)) return
        if ((e.target as Element).closest('input, textarea')) return
        // The keys can be changed: `key` is the shortcut's default key.
        const key = shortcutKey(e, ['viewer'])
        if (key === null) return
        if (key === 'e' || key === 'r') {
          e.preventDefault()
          onEdit(note)
        } else if (key === 'd') {
          e.preventDefault()
          onDelete(note)
        } else if (key === 'j' || key === 'k') {
          // Scroll the note (the scroll container), vim-style.
          e.preventDefault()
          e.currentTarget
            .querySelector('[data-note-scroll]')
            ?.scrollBy({ top: key === 'j' ? SCROLL_STEP : -SCROLL_STEP })
        }
      }}
    >
      <DialogHeader className="shrink-0 gap-1 pr-8">
        <DialogDescription>
          {[...path, `Edited ${edited.format(note.updatedAt)}`].join(' / ')}
        </DialogDescription>
        <DialogTitle
          className={cn(
            note.title ? 'text-2xl leading-tight font-semibold' : 'sr-only',
          )}
        >
          {noteLabel(note)}
        </DialogTitle>
      </DialogHeader>

      {/* Only the note scrolls; code blocks scroll on their own inside it. */}
      <div
        data-note-scroll
        className="-mx-1 min-h-0 min-w-0 flex-1 overflow-y-auto px-1"
      >
        {note.body.trim() ? (
          <Markdown
            onToggleTask={(offset) => {
              const body = toggleTaskAt(note.body, offset)
              if (body !== null) toggleTask.mutate({ ...note, body })
            }}
          >
            {note.body}
          </Markdown>
        ) : (
          <p className="text-muted-foreground">
            Nothing written yet. <EditPrompt to="start" />
          </p>
        )}
      </div>

      <DialogFooter className="flex-row flex-wrap items-center justify-end shrink-0">
        <Button
          variant="destructive"
          aria-label="Delete"
          className="mr-auto max-lg:w-10 max-lg:p-0!"
          onClick={() => onDelete(note)}
        >
          <Trash2Icon data-icon="inline-start" />
          <span className="max-lg:hidden">Delete</span>
          <ShortcutKey id="viewer.delete" className="max-lg:hidden" />
        </Button>
        <Button
          variant="outline"
          aria-label="Copy text"
          className="max-lg:w-10 max-lg:p-0!"
          onClick={copy}
          disabled={!note.body}
        >
          <CopyIcon data-icon="inline-start" />
          <span className="max-lg:hidden">Copy text</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                aria-label="Download"
                className="max-lg:w-10 max-lg:p-0!"
              />
            }
          >
            <DownloadIcon data-icon="inline-start" />
            <span className="max-lg:hidden">Download</span>
            <ChevronDownIcon data-icon="inline-end" className="max-lg:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => save('file', () => downloadMarkdown(note))}
              >
                <FileTextIcon />
                Markdown (.md)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => save('PDF', () => downloadPdf(note, path))}
              >
                <FileDownIcon />
                PDF
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void printNote(note, path)}>
              <PrinterIcon />
              Print…
              <DropdownMenuShortcut>{MOD_LABEL}+P</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Focused on open so e / d / Esc work straight away. */}
        <Button autoFocus onClick={() => onEdit(note)}>
          <PencilIcon data-icon="inline-start" />
          Edit
          <ShortcutKey id="viewer.edit" className="max-lg:hidden" />
        </Button>
      </DialogFooter>
      {printElement}
    </div>
  )
}

function countFolders(node: FolderNode): number {
  return node.folders.reduce((n, f) => n + 1 + countFolders(f), 0)
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** Names what went, and says so when notes went to the bin (folders don't). */
function deletedToast(
  state: Extract<EditorState, { kind: 'delete-note' | 'delete-folder' }>,
) {
  if (state.kind === 'delete-note') {
    return {
      title: `Moved “${noteLabel(state.note)}” to the bin`,
      description: 'Restore it from ⋮ → Bin within a day.',
      type: 'success',
    }
  }
  const notes = state.node.noteCount
  return {
    title: `Deleted “${state.node.folder.name}”`,
    description: notes
      ? `${plural(notes, 'note')} went to the bin (⋮ → Bin) for a day.`
      : undefined,
    type: 'success',
  }
}

function DeleteConfirm({
  state,
  onDone,
}: {
  state: Extract<EditorState, { kind: 'delete-note' | 'delete-folder' }>
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () =>
      state.kind === 'delete-note'
        ? deleteNote({ data: { id: state.note.id } })
        : deleteFolder({ data: { id: state.node.folder.id } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries(notesTreeQueryOptions),
        queryClient.invalidateQueries(notesBinQueryOptions),
      ])
      toast.add(deletedToast(state))
      onDone()
    },
    onError: (error) =>
      toast.add({
        title: "Couldn't delete",
        description: error.message,
        type: 'error',
      }),
  })
  useConfirmKey(() => {
    if (!remove.isPending) remove.mutate()
  })

  let title: string
  let description: string
  if (state.kind === 'delete-note') {
    title = `Delete “${noteLabel(state.note)}”?`
    description = 'It goes to the bin (⋮ menu) for a day, then it’s gone.'
  } else {
    const subfolders = countFolders(state.node)
    const notes = state.node.noteCount
    title = `Delete “${state.node.folder.name}”?`
    description =
      subfolders || notes
        ? `This also deletes ${[
            subfolders && plural(subfolders, 'subfolder'),
            notes && plural(notes, 'note'),
          ]
            .filter(Boolean)
            .join(' and ')} inside it. The notes go to the bin for a day.`
        : 'The folder is empty.'
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          {remove.isPending && <Spinner data-icon="inline-start" />}
          Delete
          <ShortcutKey id="global.confirm" className="max-lg:hidden" />
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
