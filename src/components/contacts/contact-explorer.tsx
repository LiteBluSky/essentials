import { ContactRoundIcon, PlusIcon, UserIcon } from 'lucide-react'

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
import { findFolder } from '@/lib/contacts/tree'
import type { Tree } from '@/lib/contacts/tree'
import type { OpenEditor } from './editor'
import { ContactMenuItems, FolderMenuItems } from './contact-tree'

/** Contacts on a phone: one folder's subfolders and contacts as a grid (see
 * `components/folder-explorer.tsx`). Needs a `TreeDndProvider` around it
 * (the menus' move up / down). */
export function ContactExplorer({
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
  const contacts = id === null ? tree.contacts : (node?.contacts ?? [])

  return (
    <div className="flex flex-col gap-3">
      <ExplorerPath
        rootLabel="Contacts"
        path={path}
        onOpen={onOpen}
        onUp={onUp}
      />
      {!folders.length && !contacts.length ? (
        <ExplorerEmpty icon={ContactRoundIcon}>
          <Button
            onClick={() =>
              onEdit({ kind: 'contact', mode: 'edit', folderId: id })
            }
          >
            <PlusIcon data-icon="inline-start" />
            New contact here
          </Button>
        </ExplorerEmpty>
      ) : (
        <ExplorerGrid>
          {folders.map((child) => (
            <FolderTile
              key={child.folder.id}
              folder={child.folder}
              detail={countLabel(
                child.contactCount,
                'contact',
                'contacts',
                child.folders.length,
              )}
              menu={
                <FolderMenuItems node={child} onEdit={onEdit} onExpand={noop} />
              }
              onOpen={onOpen}
            />
          ))}
          {contacts.map((contact) => (
            <ItemTile
              key={contact.id}
              icon={UserIcon}
              label={contact.name}
              detail={contact.knownFrom || contact.phone || contact.email}
              onClick={() =>
                onEdit({ kind: 'contact', mode: 'view', contactId: contact.id })
              }
              menu={<ContactMenuItems contact={contact} onEdit={onEdit} />}
              dimmed={cutId === contact.id}
            />
          ))}
        </ExplorerGrid>
      )}
    </div>
  )
}

const noop = () => {}
