/**
 * Bookmarks (the web app's /bookmarks): favourites, the search, the folder
 * tree. A tap opens the link in the browser.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { useMemo, useState } from 'react'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

import type { Link } from '@/db/schema'
import { MAX_FAVORITES, linkInput } from '@/lib/bookmarks/schemas'
import type { LinkInput } from '@/lib/bookmarks/schemas'
import {
  buildTree,
  childIds,
  favoriteLinks,
  filterTree,
  flattenFolders,
  hostname,
} from '@/lib/bookmarks/tree'
import type { FolderNode } from '@/lib/bookmarks/tree'
import {
  bookmarksBinQueryOptions,
  bookmarksTreeQueryOptions,
  createFolder,
  createLink,
  deleteFolder,
  deleteFromBin,
  deleteLink,
  emptyBin,
  favoriteLink,
  moveBookmark,
  restoreFromBin,
  updateFolder,
  updateLink,
} from '@/server/bookmarks.functions'
import { AppScreen, SearchBox, useHeaderActions } from '~/components/app-screen'
import { BinSheet } from '~/components/bin-sheet'
import { ancestry, useFolderApp } from '~/components/folder-app'
import { useConnected } from '~/components/needs-database'
import { FolderTree, ItemRow, confirmDelete, folderOptions, useExpanded } from '~/components/tree'
import type { FolderOption } from '~/components/tree'
import { openUrl, useOpenTarget } from '~/lib/open'
import { useAction } from '~/lib/use-action'
import { Select, Sheet, useMenu, useToast } from '~/ui/overlays'
import { Button, Empty, Field, Icon, Input, SectionTitle, Spinner } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['bookmarks', 'tree']

export default function BookmarksScreen() {
  return (
    <AppScreen>
      <Bookmarks />
    </AppScreen>
  )
}

type Draft = { link?: Link; folderId: number | null }

function Bookmarks() {
  const { c } = useTheme()
  const connected = useConnected()
  const openMenu = useMenu()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ ...bookmarksTreeQueryOptions, enabled: connected })
  const { expanded, toggle, open: openFolders } = useExpanded('bookmarks')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [binOpen, setBinOpen] = useState(false)

  const tree = useMemo(
    () => (query.data ? buildTree(query.data.folders, query.data.links) : null),
    [query.data],
  )
  const shown = useMemo(() => (tree ? filterTree(tree, search) : null), [tree, search])
  const favorites = useMemo(
    () => (query.data ? favoriteLinks(query.data.links) : []),
    [query.data],
  )

  const folders = useFolderApp<FolderNode, 'link'>({
    treeKey: KEY,
    noun: 'link',
    countOf: (node) => node.linkCount,
    siblingIds: (kind, parentId) => (tree ? childIds(tree, kind, parentId) : []),
    flatten: (exclude) => (tree ? flattenFolders(tree, exclude) : []),
    createFolder,
    updateFolder,
    deleteFolder,
    move: moveBookmark,
    onNewItem: (folderId) => setDraft({ folderId }),
    onFolderCreated: (parentId) => parentId !== null && openFolders([parentId]),
  })

  const favorite = useAction(
    async (link: Link) => {
      const on = link.favoritePosition === null
      if (on && favorites.length >= MAX_FAVORITES) {
        throw new Error(`At most ${MAX_FAVORITES} favourites`)
      }
      await favoriteLink({ data: { id: link.id, favorite: on } })
    },
    { invalidate: [KEY], failure: "Couldn't change the favourite" },
  )
  const save = useAction(
    async (input: LinkInput, link?: Link) => {
      if (link) await updateLink({ data: { ...input, id: link.id } })
      else {
        await createLink({ data: input })
        if (input.folderId !== null) openFolders([input.folderId])
      }
      return true
    },
    { invalidate: [KEY], failure: "Couldn't save the link" },
  )

  useHeaderActions([
    { icon: 'trash', label: 'Bin', onPress: () => setBinOpen(true) },
    { icon: 'folder-plus', label: 'New folder', onPress: () => folders.newFolder() },
    { icon: 'plus', label: 'New link', onPress: () => setDraft({ folderId: null }) },
  ])

  useOpenTarget(
    'bookmarks',
    (target) => {
      if (!query.data) return
      if (target.kind === 'item') {
        const link = query.data.links.find((l) => l.id === target.id)
        if (link) void openUrl(link.url)
      } else {
        setSearch('')
        openFolders(ancestry(query.data.folders, target.id))
      }
    },
    !!query.data,
  )

  function linkMenu(link: Link) {
    openMenu({
      title: link.title,
      items: [
        { label: 'Open', icon: 'external-link', onPress: () => void openUrl(link.url) },
        {
          label: 'Edit / move',
          icon: 'edit-2',
          onPress: () => setDraft({ link, folderId: link.folderId }),
        },
        {
          label: 'Copy URL',
          icon: 'copy',
          onPress: () => {
            void Clipboard.setStringAsync(link.url)
            toast({ title: 'Copied', type: 'success' })
          },
        },
        {
          label: link.favoritePosition === null ? 'Add to favourites' : 'Remove from favourites',
          icon: 'star',
          onPress: () => void favorite.run(link),
        },
        ...(search ? [] : folders.moveItems('link', link.id, link.folderId)),
        {
          label: 'Delete',
          icon: 'trash-2',
          destructive: true,
          onPress: () =>
            confirmDelete(`Delete "${link.title}"?`, 'It stays in the bin for a day.', async () => {
              try {
                await deleteLink({ data: { id: link.id } })
              } catch (e) {
                toast({ title: "Couldn't delete it", description: String(e), type: 'error' })
              }
              await queryClient.invalidateQueries({ queryKey: KEY })
              await queryClient.invalidateQueries({ queryKey: ['bookmarks', 'bin'] })
            }),
        },
      ],
    })
  }

  const renderLink = (link: Link, depth: number) => (
    <ItemRow
      depth={depth}
      left={
        <Icon
          name={link.favoritePosition !== null ? 'star' : 'link'}
          size={17}
          color={c.mutedForeground}
        />
      }
      title={link.title}
      subtitle={link.description || hostname(link.url)}
      onPress={() => void openUrl(link.url)}
      onMenu={() => linkMenu(link)}
    />
  )

  if (!shown || !tree) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  const header = (
    <View style={{ padding: 12, gap: 10 }}>
      {!search && favorites.length > 0 && (
        <View>
          <SectionTitle>Favourites</SectionTitle>
          {favorites.map((link) => (
            <View key={link.id} style={{ marginLeft: -34 }}>
              {renderLink(link, 0)}
            </View>
          ))}
        </View>
      )}
      <SearchBox value={search} onChange={setSearch} placeholder="Search bookmarks" />
    </View>
  )

  return (
    <>
      <FolderTree
        folders={shown.folders}
        items={shown.links}
        itemsOf={(node) => node.links}
        countOf={(node) => node.linkCount}
        expanded={expanded}
        forceOpen={search !== ''}
        onToggle={toggle}
        onFolderMenu={folders.folderMenu}
        renderItem={renderLink}
        header={header}
        empty={
          shown.folders.length === 0 && shown.links.length === 0 ? (
            <Empty
              icon="bookmark"
              title={search ? 'Nothing matches' : 'No bookmarks yet'}
              description={search ? undefined : 'Tap + to add a link.'}
            />
          ) : undefined
        }
      />
      {folders.folderSheet}
      <LinkSheet
        draft={draft}
        folders={flattenFolders(tree)}
        onClose={() => setDraft(null)}
        onSave={async (input, link) => (await save.run(input, link)) === true}
      />
      <BinSheet
        open={binOpen}
        onClose={() => setBinOpen(false)}
        queryOptions={bookmarksBinQueryOptions}
        treeKey={KEY}
        label={(row) => row.title}
        restore={restoreFromBin}
        remove={deleteFromBin}
        empty={emptyBin}
      />
    </>
  )
}

function LinkSheet(props: ComponentProps<typeof LinkForm>) {
  return props.draft ? <LinkForm {...props} /> : null
}

function LinkForm({
  draft,
  folders,
  onClose,
  onSave,
}: {
  draft: Draft | null
  folders: Array<FolderOption>
  onClose: () => void
  onSave: (input: LinkInput, link?: Link) => Promise<boolean>
}) {
  const link = draft?.link
  const [title, setTitle] = useState(link?.title ?? '')
  const [url, setUrl] = useState(link?.url ?? '')
  const [description, setDescription] = useState(link?.description ?? '')
  const [folderId, setFolderId] = useState<number | null>(
    link ? link.folderId : (draft?.folderId ?? null),
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    const trimmed = url.trim()
    const full = trimmed && !/^[a-z]+:\/\//i.test(trimmed) ? `https://${trimmed}` : trimmed
    const parsed = linkInput.safeParse({ title, url: full, description, folderId })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the link')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data, draft?.link)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={draft !== null}
      onClose={onClose}
      title={draft?.link ? 'Edit link' : 'New link'}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Field label="URL" error={error}>
        <Input
          value={url}
          onChangeText={setUrl}
          placeholder="https://example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          autoFocus={!draft?.link}
          invalid={!!error}
        />
      </Field>
      <Field label="Title">
        <Input value={title} onChangeText={setTitle} placeholder="Optional: the site's name" />
      </Field>
      <Field label="Folder">
        <Select title="Folder" value={folderId} options={folderOptions(folders)} onChange={setFolderId} />
      </Field>
      <Field label="Description">
        <Input value={description} onChangeText={setDescription} multiline placeholder="Optional" />
      </Field>
    </Sheet>
  )
}
