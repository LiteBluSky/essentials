import { GlobeIcon } from 'lucide-react'

import { useRecordLink } from '@/hooks/bookmarks/use-record-link'
import { RowContextMenu } from '@/components/row-context-menu'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import type { Link } from '@/db/schema'
import { hostname } from '@/lib/bookmarks/tree'
import type { OpenEditor } from './editor'
import { LinkMenu, LinkMenuItems } from './bookmark-tree'

// Up to 9 favourite links above the tree; key 1-9 opens the matching one.
// Each row has the same hover menu as the link in the tree. On phones
// they're two across (just the name; a long press for the menu), so the
// folders under them stay in view.
export function FavoritesList({
  favorites,
  onEdit,
  onToggleFavorite,
}: {
  favorites: Array<Link>
  onEdit: OpenEditor
  onToggleFavorite: (linkId: number) => void
}) {
  const recordLink = useRecordLink()
  if (!favorites.length) return null
  return (
    <section aria-labelledby="favorites-heading" className="flex flex-col">
      <h2
        id="favorites-heading"
        className="px-2.5 pb-1 text-sm max-lg:px-0 max-lg:pb-2 font-medium text-muted-foreground"
      >
        Favourites
      </h2>
      <ul
        data-nav="list"
        className="flex flex-col max-lg:grid max-lg:grid-cols-2 max-lg:gap-2 sm:max-lg:grid-cols-3"
      >
        {favorites.map((link, i) => (
          <RowContextMenu
            key={link.id}
            menu={
              <LinkMenuItems
                link={link}
                onEdit={onEdit}
                onToggleFavorite={onToggleFavorite}
              />
            }
            render={
              <li
                data-nav-row
                className="group/row flex min-w-0 items-center gap-1"
              />
            }
          >
            <Button
              data-nav-item
              variant="ghost"
              className="min-w-0 flex-1 justify-start max-lg:h-11 max-lg:border-border max-lg:px-3 max-lg:active:bg-muted"
              nativeButton={false}
              render={<a href={link.url} target="_blank" rel="noreferrer" />}
              onClick={() => recordLink(link)}
            >
              <Kbd className="max-lg:hidden">{i + 1}</Kbd>
              <GlobeIcon />
              <span className="truncate">{link.title}</span>
              <span className="truncate text-muted-foreground max-lg:hidden">
                {hostname(link.url)}
              </span>
            </Button>

            <span className="contents max-lg:hidden">
              <LinkMenu
                link={link}
                onEdit={onEdit}
                onToggleFavorite={onToggleFavorite}
              />
            </span>
          </RowContextMenu>
        ))}
      </ul>
    </section>
  )
}
