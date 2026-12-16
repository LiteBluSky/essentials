import { queryOptions } from '@tanstack/react-query'
import { createServerFn } from '@tanstack/react-start'

import {
  bookmarksFile,
  byId,
  favoriteInput,
  folderInput,
  linkInput,
  moveInput,
  updateFolderInput,
  updateLinkInput,
} from '@/lib/bookmarks/schemas'
import {
  clearBin,
  editFolder,
  editLink,
  importFile,
  insertFolder,
  insertLink,
  loadBin,
  loadTree,
  moveItem,
  removeFolder,
  removeFromBin,
  removeLink,
  restoreLink,
  setFavorite,
} from './bookmarks.server'
import { readLinkPreview } from './web-page.server'

// No auth by design: the app only listens on localhost (see CLAUDE.md).

export const getTree = createServerFn({ method: 'GET' }).handler(() =>
  loadTree(),
)

export const bookmarksTreeQueryOptions = queryOptions({
  queryKey: ['bookmarks', 'tree'],
  queryFn: () => getTree(),
})

export const createFolder = createServerFn({ method: 'POST' })
  .validator(folderInput)
  .handler(({ data }) => insertFolder(data))

export const updateFolder = createServerFn({ method: 'POST' })
  .validator(updateFolderInput)
  .handler(async ({ data: { id, ...input } }) => {
    await editFolder(id, input)
  })

export const deleteFolder = createServerFn({ method: 'POST' })
  .validator(byId)
  .handler(async ({ data }) => {
    await removeFolder(data.id)
  })

export const createLink = createServerFn({ method: 'POST' })
  .validator(linkInput)
  .handler(({ data }) => insertLink(data))

export const updateLink = createServerFn({ method: 'POST' })
  .validator(updateLinkInput)
  .handler(async ({ data: { id, ...input } }) => {
    await editLink(id, input)
  })

export const deleteLink = createServerFn({ method: 'POST' })
  .validator(byId)
  .handler(async ({ data }) => {
    await removeLink(data.id)
  })

/** "Get preview" in the link form: the site's title, description and
 * picture, fetched once, only when asked. */
export const fetchLinkPreview = createServerFn({ method: 'POST' })
  .validator(linkInput.pick({ url: true }))
  .handler(({ data }) => readLinkPreview(data.url))

export const favoriteLink = createServerFn({ method: 'POST' })
  .validator(favoriteInput)
  .handler(async ({ data }) => {
    await setFavorite(data)
  })

export const moveBookmark = createServerFn({ method: 'POST' })
  .validator(moveInput)
  .handler(async ({ data }) => {
    await moveItem(data)
  })

export const importBookmarks = createServerFn({ method: 'POST' })
  .validator(bookmarksFile)
  .handler(({ data }) => importFile(data))

// ---- Bin: deleted links, kept for a day -----------------------------------

export const getBin = createServerFn({ method: 'GET' }).handler(() => loadBin())

export const bookmarksBinQueryOptions = queryOptions({
  queryKey: ['bookmarks', 'bin'],
  queryFn: () => getBin(),
})

export const restoreFromBin = createServerFn({ method: 'POST' })
  .validator(byId)
  .handler(({ data }) => restoreLink(data.id))

export const deleteFromBin = createServerFn({ method: 'POST' })
  .validator(byId)
  .handler(async ({ data }) => {
    await removeFromBin(data.id)
  })

export const emptyBin = createServerFn({ method: 'POST' }).handler(async () => {
  await clearBin()
})
