import { KeyRoundIcon, PlusIcon } from 'lucide-react'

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
import { findFolder, siteLabel } from '@/lib/passwords/tree'
import type { Tree } from '@/lib/passwords/tree'
import type { OpenEditor } from './editor'
import { FolderMenuItems, PasswordMenuItems } from './password-tree'

/** Passwords on a phone: one folder's subfolders and passwords as a grid (see
 * `components/folder-explorer.tsx`). Needs a `TreeDndProvider` around it
 * (the menus' move up / down). */
export function PasswordExplorer({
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
  const passwords = id === null ? tree.passwords : (node?.passwords ?? [])

  return (
    <div className="flex flex-col gap-3">
      <ExplorerPath
        rootLabel="Passwords"
        path={path}
        onOpen={onOpen}
        onUp={onUp}
      />
      {!folders.length && !passwords.length ? (
        <ExplorerEmpty icon={KeyRoundIcon}>
          <Button
            onClick={() =>
              onEdit({ kind: 'password', mode: 'edit', folderId: id })
            }
          >
            <PlusIcon data-icon="inline-start" />
            New password here
          </Button>
        </ExplorerEmpty>
      ) : (
        <ExplorerGrid>
          {folders.map((child) => (
            <FolderTile
              key={child.folder.id}
              folder={child.folder}
              detail={countLabel(
                child.passwordCount,
                'password',
                'passwords',
                child.folders.length,
              )}
              menu={
                <FolderMenuItems node={child} onEdit={onEdit} onExpand={noop} />
              }
              onOpen={onOpen}
            />
          ))}
          {passwords.map((password) => (
            <ItemTile
              key={password.id}
              icon={KeyRoundIcon}
              label={password.name}
              detail={password.username || siteLabel(password.url)}
              onClick={() =>
                onEdit({
                  kind: 'password',
                  mode: 'view',
                  passwordId: password.id,
                })
              }
              menu={<PasswordMenuItems password={password} onEdit={onEdit} />}
              dimmed={cutId === password.id}
            />
          ))}
        </ExplorerGrid>
      )}
    </div>
  )
}

const noop = () => {}
