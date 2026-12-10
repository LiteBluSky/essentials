import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { KeyRoundIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { PasswordTree } from '@/components/passwords/password-tree'
import type { EditorState } from '@/components/passwords/editor'
import { EditorDialogs } from '@/components/passwords/editor-dialogs'
import { ImportExportMenu } from '@/components/passwords/import-export-menu'
import { ShortcutsDialog } from '@/components/passwords/shortcuts-dialog'
import { TreeDndProvider } from '@/components/passwords/tree-dnd'
import { LockScreen } from '@/components/passwords/vault-forms'
import {
  copyPassword,
  copyUsername,
  useOpenSite,
} from '@/components/passwords/actions'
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
import { useCutPassword } from '@/hooks/passwords/use-cut-password'
import { useExpandedFolders } from '@/hooks/use-expanded-folders'
import { useExplorer } from '@/hooks/use-explorer'
import { folderSearch, restoreFolder, useFolderGrid } from '@/lib/explorer'
import { PasswordExplorer } from '@/components/passwords/password-explorer'
import { useGlobalSearch } from '@/hooks/use-global-search'
import { useTreeKeyboard } from '@/hooks/passwords/use-tree-keyboard'
import { APP_NAME } from '@/lib/config'
import { useTreeQuery } from '@/stores/ui'
import { useShortcuts } from '@/lib/shortcuts'
import { buildTree, filterTree, findFolder } from '@/lib/passwords/tree'
import { lockVault, touchVault, useUnlocked } from '@/lib/passwords/vault'
import { databasesQueryOptions } from '@/server/databases.functions'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import {
  passwordVaultQueryOptions,
  passwordsTreeQueryOptions,
} from '@/server/passwords.functions'

export const Route = createFileRoute('/passwords')({
  // `?folder=<id>`: the folder the phone grid shows (lib/explorer.ts).
  validateSearch: z.object({ folder: folderSearch }),
  beforeLoad: (ctx) => restoreFolder('passwords', ctx),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(passwordsTreeQueryOptions),
      context.queryClient.ensureQueryData(passwordVaultQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Passwords · ${APP_NAME}` }] }),
  component: Home,
})

// The Passwords app: logins in folders, like Contacts, but each password
// and its notes are encrypted in the browser with the master password
// (lib/passwords/vault.ts). Locked, the page shows only the unlock (or
// "choose a master password") form; the vault locks again after
// `IDLE_LOCK_MS` without a key press or click, on reload, or with `L`.
// Kept away from Jarvis: not in its search, no tools, no `@` references.
function Home() {
  const openSite = useOpenSite()
  const { data } = useSuspenseQuery(passwordsTreeQueryOptions)
  const { data: vault } = useSuspenseQuery(passwordVaultQueryOptions)
  const unlocked = useUnlocked() && vault !== null
  const tree = useMemo(() => buildTree(data.folders, data.passwords), [data])

  // Kept across app switches (stores/ui.ts).
  const [query, setQuery] = useTreeQuery('passwords')
  const visible = useMemo(() => filterTree(tree, query), [tree, query])
  const searching = query.trim().length > 0

  const { expanded, setOpen, collapseAll } = useExpandedFolders('passwords')
  // Phones: one folder at a time, as a grid (`?folder=`).
  const explorer = useExplorer(
    'passwords',
    Route.useSearch().folder,
    data.folders,
  )
  // Desktop: the grid (default) or the tree (the toggle by the search).
  const folderGrid = useFolderGrid()

  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const openEditor = (state: EditorState) => {
    setEditor(state)
    setEditorOpen(true)
  }

  // A password picked in the global search while locked opens once
  // unlocked; locking closes whatever was open.
  const [pendingOpen, setPendingOpen] = useState<number | null>(null)
  useEffect(() => {
    if (!unlocked) {
      setEditorOpen(false)
      return
    }
    if (pendingOpen === null) return
    openEditor({ kind: 'password', mode: 'view', passwordId: pendingOpen })
    setPendingOpen(null)
  }, [unlocked])
  // Any key press or click here keeps it unlocked.
  useEffect(() => {
    if (!unlocked) return
    window.addEventListener('keydown', touchVault, true)
    window.addEventListener('pointerdown', touchVault, true)
    return () => {
      window.removeEventListener('keydown', touchVault, true)
      window.removeEventListener('pointerdown', touchVault, true)
    }
  }, [unlocked])

  // `z` / the header button: search every app. Picks for this app land here.
  const globalSearch = useGlobalSearch({
    app: 'passwords',
    revealFolder: explorer.reveal,
    folders: data.folders,
    setFolderOpen: setOpen,
    clearSearch: () => setQuery(''),
    openItem: (id) => {
      if (unlocked) {
        openEditor({ kind: 'password', mode: 'view', passwordId: id })
      } else setPendingOpen(id)
    },
    enabled: !editorOpen && !helpOpen,
  })
  const dialogOpen = editorOpen || helpOpen || globalSearch.open

  const searchRef = useRef<HTMLInputElement>(null)
  const focusSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }
  const clipboard = useCutPassword({
    tree,
    passwords: data.passwords,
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
        const password = data.passwords.find((p) => p.id === id)
        if (password) {
          openEditor({
            kind: 'password',
            mode: 'edit',
            password,
            folderId: password.folderId,
          })
        }
      }
    },
    onDelete: (kind, id) => {
      if (kind === 'folder') {
        const node = findFolder(tree, id)
        if (node) openEditor({ kind: 'delete-folder', node })
      } else {
        const password = data.passwords.find((c) => c.id === id)
        if (password) openEditor({ kind: 'delete-password', password })
      }
    },
    onNew: (pointed) => {
      // Nothing pointed at: the folder the grid shows (else top level).
      const folderId = pointed ?? explorer.newIn()
      if (folderId !== null) setOpen(folderId, true)
      openEditor({ kind: 'password', mode: 'edit', folderId })
    },
    onCut: clipboard.cut,
    onPaste: clipboard.paste,
    onCancelCut: clipboard.cancel,
    onCopyUsername: (id) => {
      const password = data.passwords.find((p) => p.id === id)
      if (password) copyUsername(password)
    },
    onCopyPassword: (id) => {
      const password = data.passwords.find((p) => p.id === id)
      if (password) copyPassword(password)
    },
    onOpenSite: (id) => {
      const password = data.passwords.find((p) => p.id === id)
      if (password) openSite(password)
    },
    onLock: lockVault,
    enabled: !dialogOpen && unlocked,
  })
  // Disabled while a dialog is open so shortcuts don't stack editors.
  useShortcuts(
    {
      'global.search': focusSearch,
      'global.newFolder': () => openEditor({ kind: 'folder', parentId: null }),
    },
    !dialogOpen && unlocked,
  )

  const isEmpty = !tree.folders.length && !tree.passwords.length
  const noMatches = !visible.folders.length && !visible.passwords.length

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <AppHeader
        actions={
          <>
            <NewFolderButton
              disabled={!unlocked}
              onClick={() =>
                openEditor({ kind: 'folder', parentId: explorer.newIn() })
              }
            />
            <NewItemButton
              label="New password"
              shortcut="tree.new"
              disabled={!unlocked}
              onClick={() =>
                openEditor({
                  kind: 'password',
                  mode: 'edit',
                  folderId: explorer.newIn(),
                })
              }
            />
          </>
        }
        menu={<ImportExportMenu tree={tree} unlocked={unlocked} />}
        onSearch={() => globalSearch.setOpen(true)}
        onHelp={() => setHelpOpen(true)}
      />

      <AssistantBox enabled={!dialogOpen} />

      {!unlocked ? (
        <LockScreen vault={vault} />
      ) : (
        <>
          <div className="flex gap-2">
            <TreeSearch
              className="min-w-0 flex-1"
              inputRef={searchRef}
              treeRef={treeRef}
              placeholder="Search passwords…"
              value={query}
              onChange={setQuery}
            />
            <FolderLayoutToggle />
          </div>

          <Separator />

          {isEmpty ? (
            <EmptyTree
              icon={<KeyRoundIcon />}
              title="No passwords yet"
              description="Logins are encrypted in this browser before they’re saved. Folders group them (work, banks…)."
              newLabel="New password"
              onNew={() =>
                openEditor({ kind: 'password', mode: 'edit', folderId: null })
              }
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
                  <PasswordTree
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
                    <PasswordExplorer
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
        </>
      )}

      <EditorDialogs
        tree={tree}
        passwords={data.passwords}
        state={editor}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        onChange={setEditor}
        onSaved={(id) => {
          // Keep the password visible in the tree: open its folders.
          let folderId =
            data.passwords.find((p) => p.id === id)?.folderId ?? null
          while (folderId !== null) {
            setOpen(folderId, true)
            const current: number = folderId
            folderId =
              data.folders.find((f) => f.id === current)?.parentId ?? null
          }
        }}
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
