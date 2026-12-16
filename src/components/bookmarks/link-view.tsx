import { ExternalLinkIcon, PencilIcon, Trash2Icon } from 'lucide-react'

import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/responsive-dialog'
import { ReferenceText } from '@/components/reference'
import { ShortcutKey } from '@/components/shortcut-key'
import { Button } from '@/components/ui/button'
import type { Link } from '@/db/schema'
import { useRecordLink } from '@/hooks/bookmarks/use-record-link'
import { hostname } from '@/lib/bookmarks/tree'
import { imageUrl } from '@/lib/images'
import { isShortcut, shortcutKey } from '@/lib/shortcuts'

/** A link's preview: its picture, title, site and description, without
 * going there. `o` / Enter opens it, `e` edits, `d` deletes. */
export function LinkView({
  link,
  path,
  onEdit,
  onDelete,
  onOpened,
}: {
  link: Link
  /** The names of the folders it's in. */
  path: Array<string>
  onEdit: () => void
  onDelete: () => void
  /** The site was opened in a new tab. */
  onOpened: () => void
}) {
  const recordLink = useRecordLink()
  const openSite = () => {
    recordLink(link)
    window.open(link.url, '_blank', 'noreferrer')
    onOpened()
  }

  return (
    <div
      className="flex min-h-0 flex-col gap-6"
      onKeyDown={(e) => {
        if (isShortcut(e, 'tree.open')) {
          e.preventDefault()
          openSite()
          return
        }
        const key = shortcutKey(e, ['viewer'])
        if (key === 'e' || key === 'r') {
          e.preventDefault()
          onEdit()
        } else if (key === 'd') {
          e.preventDefault()
          onDelete()
        }
      }}
    >
      <DialogHeader className="gap-1 pr-8">
        <DialogDescription>
          {[...path, hostname(link.url)].join(' / ')}
        </DialogDescription>
        <DialogTitle className="text-xl leading-tight font-semibold">
          {link.title}
        </DialogTitle>
      </DialogHeader>
      {link.image && (
        <img
          src={imageUrl(link.image)}
          alt=""
          className="max-h-[45dvh] w-full rounded-lg border object-contain"
        />
      )}
      {link.description && (
        <p className="text-sm whitespace-pre-wrap">
          <ReferenceText>{link.description}</ReferenceText>
        </p>
      )}
      <p className="text-sm break-all text-muted-foreground">{link.url}</p>
      <DialogFooter className="flex-row flex-wrap items-center justify-end">
        <Button variant="destructive" className="mr-auto" onClick={onDelete}>
          <Trash2Icon data-icon="inline-start" />
          Delete
          <ShortcutKey id="viewer.delete" className="max-lg:hidden" />
        </Button>
        <Button variant="outline" onClick={onEdit}>
          <PencilIcon data-icon="inline-start" />
          Edit
          <ShortcutKey id="viewer.edit" className="max-lg:hidden" />
        </Button>
        <Button autoFocus onClick={openSite}>
          <ExternalLinkIcon data-icon="inline-start" />
          Open link
          <ShortcutKey id="tree.open" className="max-lg:hidden" />
        </Button>
      </DialogFooter>
    </div>
  )
}
