import { useQueryClient } from '@tanstack/react-query'

import type { Link } from '@/db/schema'
import { useRecordOpen } from '@/stores/recents'
import { bookmarksTreeQueryOptions } from '@/server/bookmarks.functions'

/** A link being opened: into the global search's recents, with its
 * folder path (from the tree, when loaded). */
export function useRecordLink() {
  const queryClient = useQueryClient()
  const record = useRecordOpen()
  return (link: Pick<Link, 'id' | 'title' | 'url' | 'folderId'>) => {
    const folders =
      queryClient.getQueryData(bookmarksTreeQueryOptions.queryKey)?.folders ??
      []
    const names: Array<string> = []
    let at = link.folderId
    while (at !== null) {
      const folder = folders.find((f) => f.id === at)
      if (!folder) break
      names.unshift(folder.name)
      at = folder.parentId
    }
    record({
      app: 'bookmarks',
      kind: 'item',
      id: link.id,
      label: link.title,
      path: names.join(' / '),
      url: link.url,
    })
  }
}
