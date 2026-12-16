import type { Folder, Link } from '@/db/schema'
import type { FolderNode } from '@/lib/bookmarks/tree'
import type { LinkDraft } from '@/lib/share'

// What the page's dialogs are currently editing. One at a time.
export type EditorState =
  | {
      kind: 'link'
      link?: Link
      folderId: number | null
      /** A new link filled in from the phone's Share sheet. */
      draft?: LinkDraft
    }
  /** Its picture and details, without opening the site. */
  | { kind: 'view-link'; linkId: number }
  | { kind: 'folder'; folder?: Folder; parentId: number | null }
  | { kind: 'delete-link'; link: Link }
  | { kind: 'delete-folder'; node: FolderNode }

export type OpenEditor = (state: EditorState) => void
