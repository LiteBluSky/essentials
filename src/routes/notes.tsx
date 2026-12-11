import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { NotebookPenIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { EditorState } from '@/components/notes/editor'
import { EditorDialogs } from '@/components/notes/editor-dialogs'
import { ImportExportMenu } from '@/components/notes/import-export-menu'
import { NoteExplorer } from '@/components/notes/note-explorer'
import { NoteTree } from '@/components/notes/note-tree'
import { QuickNotes } from '@/components/notes/quick-notes'
import { ShortcutsDialog } from '@/components/notes/shortcuts-dialog'
import { TreeDndProvider } from '@/components/notes/tree-dnd'
import { AppFooter } from '@/components/app-footer'
import {
  AppHeader,
  NewFolderButton,
  NewItemButton,
} from '@/components/app-header'
import {
  EmptyTree,
  NoMatches,
  FolderLayoutToggle,
  TreeSearch,
} from '@/components/tree-page'
import { AssistantBox } from '@/components/assistant-box'
import { GlobalSearch } from '@/components/global-search'
import { Separator } from '@/components/ui/separator'
import { useCutNote } from '@/hooks/notes/use-cut-note'
import { useExpandedFolders } from '@/hooks/use-expanded-folders'
import { useGlobalSearch } from '@/hooks/use-global-search'
import { useTreeKeyboard } from '@/hooks/notes/use-tree-keyboard'
import { useViewNote } from '@/hooks/notes/use-view-note'
import { useExplorer } from '@/hooks/use-explorer'
import { folderSearch, restoreFolder, useFolderGrid } from '@/lib/explorer'
import { noteDraft } from '@/lib/share'
import { cn } from '@/lib/utils'
import { APP_NAME } from '@/lib/config'
import { useTreeQuery } from '@/stores/ui'
import { useShortcuts } from '@/lib/shortcuts'
import {
  QUICK_COUNT,
  buildTree,
  filterTree,
  findFolder,
  quickNotes,
} from '@/lib/notes/tree'
import { databasesQueryOptions } from '@/server/databases.functions'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { notesTreeQueryOptions } from '@/server/notes.functions'

export const Route = createFileRoute('/notes')({
  // `?folder=<id>`: the folder the phone grid shows (lib/explorer.ts).
  // `?share=`: shared from the phone (routes/share.tsx), opened as new.
  validateSearch: z.object({
    folder: folderSearch,
    share: noteDraft.optional().catch(undefined),
  }),
  beforeLoad: (ctx) => restoreFolder('notes', ctx),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(notesTreeQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Notes · ${APP_NAME}` }] }),
  component: Home,
})

function Home() {
  const { data } = useSuspenseQuery(notesTreeQueryOptions)
  const tree = useMemo(() => buildTree(data.folders, data.notes), [data])

  // Kept across app switches (stores/ui.ts).
  const [query, setQuery] = useTreeQuery('notes')
  const visible = useMemo(() => filterTree(tree, query), [tree, query])
  const searching = query.trim().length > 0
  const quick = useMemo(() => quickNotes(data.notes), [data.notes])
  const viewNote = useViewNote()

  const { expanded, setOpen, collapseAll } = useExpandedFolders('notes')
  // Phones: one folder at a time, as a grid (`?folder=`).
  const explorer = useExplorer('notes', Route.useSearch().folder, data.folders)
  // Desktop: the grid (default) or the tree (the toggle by the search).
  const folderGrid = useFolderGrid()
  const inFolder = explorer.current !== null

  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const openEditor = (state: EditorState) => {
    // Opening a note's preview counts for "Recent" / "Most viewed".
    if (state.kind === 'note' && state.mode === 'view') viewNote(state.noteId)
    setEditor(state)
    setEditorOpen(true)
  }
  // Shared from the phone's Share sheet: a new one, filled in. Then the
  // draft leaves the URL, so a reload doesn't open it again.
  const shared = Route.useSearch().share
  const navigateHere = useNavigate({ from: '/notes' })
  useEffect(() => {
    if (!shared) return
    openEditor({
      kind: 'note',
      mode: 'edit',
      folderId: explorer.newIn(),
      draft: shared,
    })
    void navigateHere({
      search: (prev) => ({ ...prev, share: undefined }),
      replace: true,
    })
  }, [shared]) // Once per share.

  const newNote = (folderId: number | null = null) =>
    openEditor({ kind: 'note', mode: 'edit', folderId })

  // `z` / the header button: search every app. Picks for this app land here.
  const globalSearch = useGlobalSearch({
    app: 'notes',
    folders: data.folders,
    setFolderOpen: setOpen,
    clearSearch: () => setQuery(''),
    openItem: (id) => openEditor({ kind: 'note', mode: 'view', noteId: id }),
    revealFolder: explorer.reveal,
    enabled: !editorOpen && !helpOpen,
  })
  const dialogOpen = editorOpen || helpOpen || globalSearch.open

  const searchRef = useRef<HTMLInputElement>(null)
  const focusSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }
  const clipboard = useCutNote({
    tree,
    notes: data.notes,
    onExpand: (id) => setOpen(id, true),
  })

  const treeRef = useRef<HTMLDivElement>(null)
  useTreeKeyboard({
    containerRef: treeRef,
    expanded,
    setOpen,
    collapseAll,
    onSearch: focusSearch,
    onClearSearch: () => {
      if (!searching) return false
      // Folders stop being forced open, so expand the focused row's
      // ancestors to keep it visible (and focused).
      const active = document.activeElement
      let parentId =
        active instanceof HTMLElement && active.dataset.parentId
          ? Number(active.dataset.parentId)
          : null
      while (parentId !== null) {
        setOpen(parentId, true)
        const id: number = parentId
        parentId = data.folders.find((f) => f.id === id)?.parentId ?? null
      }
      setQuery('')
      return true
    },
    onHelp: () => setHelpOpen(true),
    onEdit: (kind, id) => {
      if (kind === 'folder') {
        const folder = data.folders.find((f) => f.id === id)
        if (folder) openEditor({ kind, folder, parentId: folder.parentId })
      } else {
        const note = data.notes.find((n) => n.id === id)
        if (note) {
          openEditor({ kind, mode: 'edit', note, folderId: note.folderId })
        }
      }
    },
    onDelete: (kind, id) => {
      if (kind === 'folder') {
        const node = findFolder(tree, id)
        if (node) openEditor({ kind: 'delete-folder', node })
      } else {
        const note = data.notes.find((n) => n.id === id)
        if (note) openEditor({ kind: 'delete-note', note })
      }
    },
    onNew: (pointed) => {
      // Nothing pointed at: the folder the grid shows (else top level).
      const folderId = pointed ?? explorer.newIn()
      if (folderId !== null) setOpen(folderId, true)
      newNote(folderId)
    },
    onCut: clipboard.cut,
    onPaste: clipboard.paste,
    onCancelCut: clipboard.cancel,
    onOpenQuick: (index) => {
      // Keys 1-4: recent, 5-8: most viewed.
      const note =
        index < QUICK_COUNT
          ? quick.recent.at(index)
          : quick.popular.at(index - QUICK_COUNT)
      if (note) openEditor({ kind: 'note', mode: 'view', noteId: note.id })
    },
    enabled: !dialogOpen,
  })
  // Disabled while a dialog is open so shortcuts don't stack editors.
  useShortcuts(
    {
      'global.search': focusSearch,
      'global.newFolder': () => openEditor({ kind: 'folder', parentId: null }),
    },
    !dialogOpen,
  )

  const isEmpty = !tree.folders.length && !tree.notes.length
  const noMatches = !visible.folders.length && !visible.notes.length

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <AppHeader
        actions={
          <>
            <NewFolderButton
              onClick={() =>
                openEditor({ kind: 'folder', parentId: explorer.newIn() })
              }
            />
            <NewItemButton
              label="New note"
              shortcut="tree.new"
              onClick={() => newNote(explorer.newIn())}
            />
          </>
        }
        menu={<ImportExportMenu tree={tree} />}
        onSearch={() => globalSearch.setOpen(true)}
        onHelp={() => setHelpOpen(true)}
      />

      <AssistantBox enabled={!dialogOpen} />

      {/* Own provider so the menu's move up/down works outside the tree.
          On a phone a folder's page shows just the folder. */}
      <div className={cn('contents', inFolder && folderGrid.classes.outside)}>
        <TreeDndProvider
          tree={tree}
          enabled={false}
          onExpand={(id) => setOpen(id, true)}
        >
          <QuickNotes
            recent={quick.recent}
            popular={quick.popular}
            onEdit={openEditor}
          />
        </TreeDndProvider>
      </div>

      <div className="flex gap-2">
        <TreeSearch
          className="min-w-0 flex-1"
          inputRef={searchRef}
          treeRef={treeRef}
          placeholder="Search notes…"
          value={query}
          onChange={setQuery}
        />

        <FolderLayoutToggle />
      </div>

      <Separator />

      {isEmpty ? (
        <EmptyTree
          icon={<NotebookPenIcon />}
          title="No notes yet"
          description="Write things down in markdown. Folders keep them organised."
          newLabel="New note"
          onNew={() => newNote()}
          onNewFolder={() => openEditor({ kind: 'folder', parentId: null })}
        />
      ) : noMatches && !folderGrid.grid ? (
        <NoMatches onClear={() => setQuery('')}>
          Nothing matches “{query.trim()}”.
        </NoMatches>
      ) : (
        <>
          {/* Desktop grid: the search finds in the grid; phones filter. */}
          {noMatches && (
            <div className="lg:hidden">
              <NoMatches onClear={() => setQuery('')}>
                Nothing matches “{query.trim()}”.
              </NoMatches>
            </div>
          )}
          {/* Phones show the grid instead, but search results as a tree. */}
          <div ref={treeRef} className={folderGrid.treeClass(searching)}>
            <TreeDndProvider
              tree={tree}
              enabled={!searching}
              onExpand={(id) => setOpen(id, true)}
            >
              <NoteTree
                tree={visible}
                expanded={expanded}
                forceOpen={searching}
                onToggle={setOpen}
                onEdit={openEditor}
                cutId={clipboard.cutId}
              />
            </TreeDndProvider>
          </div>
          {folderGrid.showGrid(searching) && (
            <div className={folderGrid.gridClass(searching)}>
              <TreeDndProvider tree={tree} enabled={false} onExpand={noop}>
                <NoteExplorer
                  tree={tree}
                  path={explorer.path}
                  onOpen={explorer.open}
                  onUp={explorer.up}
                  onEdit={openEditor}
                  cutId={clipboard.cutId}
                />
              </TreeDndProvider>
            </div>
          )}
        </>
      )}

      <EditorDialogs
        tree={tree}
        notes={data.notes}
        state={editor}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        onChange={openEditor}
      />
      <GlobalSearch
        open={globalSearch.open}
        onOpenChange={globalSearch.setOpen}
      />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <AppFooter />
    </main>
  )
}

const noop = () => {}
