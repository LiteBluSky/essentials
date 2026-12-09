import { ShortcutKey } from '@/components/shortcut-key'
import { DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { ShortcutId } from '@/lib/shortcuts'

/**
 * A menu item's key, at its right (desktop only: phones have no keys), so
 * the row menus teach the tree's shortcuts. The same in every app.
 */
export function MenuShortcut({ id }: { id: ShortcutId }) {
  return (
    <DropdownMenuShortcut className="max-lg:hidden">
      <ShortcutKey id={id} />
    </DropdownMenuShortcut>
  )
}
