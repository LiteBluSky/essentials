import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import {
  BookmarkIcon,
  FolderPlusIcon,
  KeyboardIcon,
  PlusIcon,
  SearchIcon,
  SearchXIcon,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'

import { BookmarkTree } from '@/components/bookmarks/bookmark-tree'
import type { EditorState } from '@/components/bookmarks/editor'
import { EditorDialogs } from '@/components/bookmarks/editor-dialogs'
import { FavoritesList } from '@/components/bookmarks/favorites-list'
import { ImportExportMenu } from '@/components/bookmarks/import-export-menu'
import { ShortcutsDialog } from '@/components/bookmarks/shortcuts-dialog'
import { TreeDndProvider } from '@/components/bookmarks/tree-dnd'
import { AppFooter } from '@/components/app-footer'
import { AppNav } from '@/components/app-nav'
import { AssistantBox } from '@/components/assistant-box'
import { GlobalSearch } from '@/components/global-search'
import { ProfileButton } from '@/components/profile-switcher'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Separator } from '@/components/ui/separator'
import { useCutLink } from '@/hooks/bookmarks/use-cut-link'
import { useExpandedFolders } from '@/hooks/use-expanded-folders'
import { useExplorer } from '@/hooks/use-explorer'
import { folderSearch, restoreFolder } from '@/lib/explorer'
import { BookmarkExplorer } from '@/components/bookmarks/bookmark-explorer'
import { cn } from '@/lib/utils'
import { useGlobalSearch } from '@/hooks/use-global-search'
import { useFavorite } from '@/hooks/bookmarks/use-favorite'
import { useTreeKeyboard } from '@/hooks/bookmarks/use-tree-keyboard'
import { APP_NAME } from '@/lib/config'
import { useTreeQuery } from '@/stores/ui'
import { useShortcutLabels, useShortcuts } from '@/lib/shortcuts'
import {
  buildTree,
  favoriteLinks,
  filterTree,
  findFolder,
} from '@/lib/bookmarks/tree'
import { databasesQueryOptions } from '@/server/databases.functions'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { bookmarksTreeQueryOptions } from '@/server/bookmarks.functions'
import { ShortcutKey } from '@/components/shortcut-key'
import { Hint } from '@/components/hint'

export const Route = createFileRoute('/bookmarks')({
  // `?folder=<id>`: the folder the phone grid shows (lib/explorer.ts).
  validateSearch: z.object({ folder: folderSearch }),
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
  const keyLabel = useShortcutLabels()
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
  const inFolder = explorer.current !== null

  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const openEditor = (state: EditorState) => {
    setEditor(state)
    setEditorOpen(true)
  }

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
    onNew: (folderId) => {
      if (folderId !== null) setOpen(folderId, true)
      openEditor({ kind: 'link', folderId })
    },
    onCut: clipboard.cut,
    onPaste: clipboard.paste,
    onCancelCut: clipboard.cancel,
    onToggleFavorite: toggleFavorite,
    onOpenFavorite: (index) => {
      const link = favorites.at(index)
      if (link) window.open(link.url, '_blank', 'noreferrer')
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
      {/* On phones the actions spread across (the apps are at the bottom). */}
      <header className="flex items-center justify-between gap-4 max-lg:flex-col max-lg:items-stretch">
        <AppNav />
        <div className="flex justify-between gap-2">
          <div className="flex gap-2">
            <Button
              variant="outline"
              aria-label="New folder"
              className={ICON_ON_PHONES}
              onClick={() =>
                openEditor({ kind: 'folder', parentId: explorer.newIn() })
              }
            >
              <FolderPlusIcon data-icon="inline-start" />
              <span className="max-lg:hidden">Folder</span>
              <ShortcutKey id="global.newFolder" className="max-lg:hidden" />
            </Button>
            <Hint label={`New link (${keyLabel('tree.new')})`}>
              <Button
                aria-label="New link"
                size="icon"
                onClick={() =>
                  openEditor({ kind: 'link', folderId: explorer.newIn() })
                }
              >
                <PlusIcon />
              </Button>
            </Hint>
          </div>
          <ButtonGroup aria-label="Settings">
            <Hint
              label={`Search everything (${keyLabel('global.globalSearch')})`}
            >
              <Button
                variant="outline"
                size="icon"
                aria-label="Search everything"
                onClick={() => globalSearch.setOpen(true)}
              >
                <SearchIcon />
              </Button>
            </Hint>
            <ImportExportMenu tree={tree} />
            <Hint label={`Keyboard shortcuts (${keyLabel('global.help')})`}>
              <Button
                variant="outline"
                size="icon"
                aria-label="Keyboard shortcuts"
                onClick={() => setHelpOpen(true)}
              >
                <KeyboardIcon />
              </Button>
            </Hint>
            <ThemeToggle />
            <ProfileButton />
          </ButtonGroup>
        </div>
      </header>

      <AssistantBox enabled={!dialogOpen} />

      {/* Own provider so the menu's move up/down works outside the tree.
          On a phone a folder's page shows just the folder. */}
      <div className={cn('contents', inFolder && 'max-lg:hidden')}>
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

      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={searchRef}
          type="search"
          aria-label="Search links"
          placeholder="Search links…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('')
              e.currentTarget.blur()
            }
            // Jump into the tree (first match while searching).
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
              const first =
                treeRef.current?.querySelector<HTMLElement>('[data-tree-item]')
              if (first) {
                e.preventDefault()
                first.focus()
              }
            }
          }}
        />
        {!searching && (
          <InputGroupAddon align="inline-end">
            <ShortcutKey id="global.search" className="max-lg:hidden" />
          </InputGroupAddon>
        )}
      </InputGroup>

      <Separator />

      {isEmpty ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookmarkIcon />
            </EmptyMedia>
            <EmptyTitle>No links yet</EmptyTitle>
            <EmptyDescription>
              Add your first link, or create a folder to organise them.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              onClick={() => openEditor({ kind: 'link', folderId: null })}
            >
              <PlusIcon data-icon="inline-start" />
              Add link
            </Button>
          </EmptyContent>
        </Empty>
      ) : noMatches ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>No matches</EmptyTitle>
            <EmptyDescription>
              Nothing matches “{query.trim()}”.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {/* Phones show the grid instead, but search results as a tree. */}
          <div ref={treeRef} className={cn(!searching && 'max-lg:hidden')}>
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
          {!searching && (
            <div className="lg:hidden">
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

/** Header buttons that show only their icon below `lg` (phones, folds, upright tablets). */
const ICON_ON_PHONES = 'max-lg:w-8 max-lg:p-0!'
