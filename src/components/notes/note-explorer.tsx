import { FileTextIcon, NotebookPenIcon, PlusIcon } from 'lucide-react'

import {
  ExplorerEmpty,
  ExplorerGrid,
  ExplorerPath,
  FolderTile,
  ItemTile,
  countLabel,
} from '@/components/folder-explorer'
import { Button } from '@/components/ui/button'
import type { Folder } from '@/db/schema'
import { findFolder, noteLabel, noteSnippet } from '@/lib/notes/tree'
import type { Tree } from '@/lib/notes/tree'
import type { OpenEditor } from './editor'
import { FolderMenuItems, NoteMenuItems } from './note-tree'

/** Notes on a phone: one folder's subfolders and notes as a grid (see
 * `components/folder-explorer.tsx`). Needs a `TreeDndProvider` around it
 * (the menus' move up / down). */
export function NoteExplorer({
  tree,
  path,
  onOpen,
  onUp,
  onEdit,
  cutId,
}: {
  tree: Tree
  /** The folders down to the one shown (empty = top level). */
  path: Array<Folder>
  onOpen: (id: number | null) => void
  onUp: () => void
  onEdit: OpenEditor
  cutId: number | null
}) {
  const id = path.at(-1)?.id ?? null
  const node = id === null ? undefined : findFolder(tree, id)
  const folders = id === null ? tree.folders : (node?.folders ?? [])
  const notes = id === null ? tree.notes : (node?.notes ?? [])

  return (
    <div className="flex flex-col gap-3">
      <ExplorerPath rootLabel="Notes" path={path} onOpen={onOpen} onUp={onUp} />
      {!folders.length && !notes.length ? (
        <ExplorerEmpty icon={NotebookPenIcon}>
          <Button
            onClick={() => onEdit({ kind: 'note', mode: 'edit', folderId: id })}
          >
            <PlusIcon data-icon="inline-start" />
            New note here
          </Button>
        </ExplorerEmpty>
      ) : (
        <ExplorerGrid>
          {folders.map((child) => (
            <FolderTile
              key={child.folder.id}
              folder={child.folder}
              detail={countLabel(
                child.noteCount,
                'note',
                'notes',
                child.folders.length,
              )}
              menu={
                <FolderMenuItems node={child} onEdit={onEdit} onExpand={noop} />
              }
              onOpen={onOpen}
            />
          ))}
          {notes.map((note) => (
            <ItemTile
              key={note.id}
              icon={FileTextIcon}
              label={noteLabel(note)}
              detail={note.title ? noteSnippet(note.body, 60) : undefined}
              onClick={() =>
                onEdit({ kind: 'note', mode: 'view', noteId: note.id })
              }
              menu={<NoteMenuItems note={note} onEdit={onEdit} />}
              dimmed={cutId === note.id}
            />
          ))}
        </ExplorerGrid>
      )}
    </div>
  )
}

const noop = () => {}
