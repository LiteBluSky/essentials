import { useSuspenseQuery } from '@tanstack/react-query'
import { useRecordLink } from '@/hooks/bookmarks/use-record-link'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { BookmarkIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { BookmarkTree } from '@/components/bookmarks/bookmark-tree'
import type { EditorState } from '@/components/bookmarks/editor'
import { EditorDialogs } from '@/components/bookmarks/editor-dialogs'
import { FavoritesList } from '@/components/bookmarks/favorites-list'
import { ImportExportMenu } from '@/components/bookmarks/import-export-menu'
import { ShortcutsDialog } from '@/components/bookmarks/shortcuts-dialog'
import { TreeDndProvider } from '@/components/bookmarks/tree-dnd'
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
import { useCutLink } from '@/hooks/bookmarks/use-cut-link'
import { useExpandedFolders } from '@/hooks/use-expanded-folders'
import { useExplorer } from '@/hooks/use-explorer'
import { folderSearch, restoreFolder, useFolderGrid } from '@/lib/explorer'
import { linkDraft } from '@/lib/share'
import { BookmarkExplorer } from '@/components/bookmarks/bookmark-explorer'
import { cn } from '@/lib/utils'
import { useGlobalSearch } from '@/hooks/use-global-search'
import { useFavorite } from '@/hooks/bookmarks/use-favorite'
import { useTreeKeyboard } from '@/hooks/bookmarks/use-tree-keyboard'
import { APP_NAME } from '@/lib/config'
import { useTreeQuery } from '@/stores/ui'
import { useShortcuts } from '@/lib/shortcuts'
import {
  buildTree,
  favoriteLinks,
  filterTree,
  findFolder,
} from '@/lib/bookmarks/tree'
import { databasesQueryOptions } from '@/server/databases.functions'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { bookmarksTreeQueryOptions } from '@/server/bookmarks.functions'

export const Route = createFileRoute('/bookmarks')({
  // `?folder=<id>`: the folder the phone grid shows (lib/explorer.ts).
  // `?share=`: shared from the phone (routes/share.tsx), opened as new.
  validateSearch: z.object({
    folder: folderSearch,
    share: linkDraft.optional().catch(undefined),
  }),
  beforeLoad: (ctx) => restoreFolder('bookmarks', ctx),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bookmarksTreeQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Bookmarks · ${APP_NAME}` }] }),
  component: Home,
})

function Home() {
  const { data } = useSuspenseQuery(bookmarksTreeQueryOptions)
  const tree = useMemo(() => buildTree(data.folders, data.links), [data])

  // Kept across app switches (stores/ui.ts).
  const [query, setQuery] = useTreeQuery('bookmarks')
  const visible = useMemo(() => filterTree(tree, query), [tree, query])
  const searching = query.trim().length > 0
  const favorites = useMemo(() => favoriteLinks(data.links), [data])
  const toggleFavorite = useFavorite()

  const { expanded, setOpen, collapseAll } = useExpandedFolders('bookmarks')
  // Phones: one folder at a time, as a grid (`?folder=`).
  const explorer = useExplorer(
    'bookmarks',
    Route.useSearch().folder,
    data.folders,
  )
  // Desktop: the grid (default) or the tree (the toggle by the search).
  const folderGrid = useFolderGrid()
  const recordLink = useRecordLink()
  const inFolder = explorer.current !== null

  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const openEditor = (state: EditorState) => {
    setEditor(state)
    setEditorOpen(true)
  }
  // Shared from the phone's Share sheet: a new one, filled in. Then the
  // draft leaves the URL, so a reload doesn't open it again.
  const shared = Route.useSearch().share
  const navigateHere = useNavigate({ from: '/bookmarks' })
  useEffect(() => {
    if (!shared) return
    openEditor({ kind: 'link', folderId: explorer.newIn(), draft: shared })
    void navigateHere({
      search: (prev) => ({ ...prev, share: undefined }),
      replace: true,
    })
  }, [shared]) // Once per share.

  // `z` / the header button: search every app. Picks for this app land here.
  const globalSearch = useGlobalSearch({
    app: 'bookmarks',
    revealFolder: explorer.reveal,
    folders: data.folders,
    setFolderOpen: setOpen,
    clearSearch: () => setQuery(''),
    enabled: !editorOpen && !helpOpen,
  })
  const dialogOpen = editorOpen || helpOpen || globalSearch.open

  const searchRef = useRef<HTMLInputElement>(null)
  const focusSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }
  const clipboard = useCutLink({
    tree,
    links: data.links,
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
        const link = data.links.find((l) => l.id === id)
        if (link) openEditor({ kind, link, folderId: link.folderId })
      }
    },
    onDelete: (kind, id) => {
      if (kind === 'folder') {
        const node = findFolder(tree, id)
        if (node) openEditor({ kind: 'delete-folder', node })
      } else {
        const link = data.links.find((l) => l.id === id)
        if (link) openEditor({ kind: 'delete-link', link })
      }
    },
    onNew: (pointed) => {
      // Nothing pointed at: the folder the grid shows (else top level).
      const folderId = pointed ?? explorer.newIn()
      if (folderId !== null) setOpen(folderId, true)
      openEditor({ kind: 'link', folderId })
    },
    onCut: clipboard.cut,
    onPaste: clipboard.paste,
    onCancelCut: clipboard.cancel,
    onToggleFavorite: toggleFavorite,
    onOpenFavorite: (index) => {
      const link = favorites.at(index)
      if (!link) return
      recordLink(link)
      window.open(link.url, '_blank', 'noreferrer')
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

  const isEmpty = !tree.folders.length && !tree.links.length
  const noMatches = !visible.folders.length && !visible.links.length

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
              label="New link"
              shortcut="tree.new"
              onClick={() =>
                openEditor({ kind: 'link', folderId: explorer.newIn() })
              }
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
          <FavoritesList
            favorites={favorites}
            onEdit={openEditor}
            onToggleFavorite={toggleFavorite}
          />
        </TreeDndProvider>
      </div>

      <div className="flex gap-2">
        <TreeSearch
          className="min-w-0 flex-1"
          inputRef={searchRef}
          treeRef={treeRef}
          placeholder="Search links…"
          value={query}
          onChange={setQuery}
        />

        <FolderLayoutToggle />
      </div>

      <Separator />

      {isEmpty ? (
        <EmptyTree
          icon={<BookmarkIcon />}
          title="No links yet"
          description="Save the sites you come back to. Folders keep them organised."
          newLabel="New link"
          onNew={() => openEditor({ kind: 'link', folderId: null })}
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
              <BookmarkTree
                tree={visible}
                expanded={expanded}
                forceOpen={searching}
                onToggle={setOpen}
                onEdit={openEditor}
                cutId={clipboard.cutId}
                onToggleFavorite={toggleFavorite}
              />
            </TreeDndProvider>
          </div>
          {folderGrid.showGrid(searching) && (
            <div className={folderGrid.gridClass(searching)}>
              <TreeDndProvider tree={tree} enabled={false} onExpand={noop}>
                <BookmarkExplorer
                  tree={tree}
                  path={explorer.path}
                  onOpen={explorer.open}
                  onUp={explorer.up}
                  onEdit={openEditor}
                  cutId={clipboard.cutId}
                  onToggleFavorite={toggleFavorite}
                />
              </TreeDndProvider>
            </div>
          )}
        </>
      )}

      <EditorDialogs
        tree={tree}
        state={editor}
        open={editorOpen}
        onOpenChange={setEditorOpen}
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
