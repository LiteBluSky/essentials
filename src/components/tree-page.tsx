import {
  FolderPlusIcon,
  FolderTreeIcon,
  LayoutGridIcon,
  PlusIcon,
  SearchIcon,
  SearchXIcon,
} from 'lucide-react'
import { useEffect } from 'react'
import type { ReactNode, RefObject } from 'react'

import { ShortcutKey } from '@/components/shortcut-key'
import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { findActive, firstMatch } from '@/lib/grid-find'
import { useUi } from '@/stores/ui'
import { overlayOpen } from '@/components/app-switcher'
import { isShortcut, useShortcutLabels } from '@/lib/shortcuts'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { cn } from '@/lib/utils'

/**
 * The search box above every tree (Bookmarks, Notes, Tasks, Contacts,
 * Passwords): filters just that tree. Esc clears it and leaves the box,
 * Enter / ↓ jumps to the tree's first row (`[data-tree-item]` in `treeRef`).
 */
export function TreeSearch({
  inputRef,
  treeRef,
  placeholder,
  value,
  onChange,
  className,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  treeRef: RefObject<HTMLElement | null>
  /** "Search notes…": also its accessible name, without the ellipsis. */
  placeholder: string
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        type="search"
        aria-label={placeholder.replace(/…$/, '')}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // A find in the grid (lib/grid-find.ts): Enter / ↓ / Esc leave the
          // box onto the first match, keeping the search (q clears it).
          if (
            (e.key === 'Escape' ||
              e.key === 'Enter' ||
              e.key === 'ArrowDown') &&
            findActive(value)
          ) {
            e.preventDefault()
            const first = firstMatch(value)
            if (first) first.focus()
            else e.currentTarget.blur()
            return
          }
          if (e.key === 'Escape') {
            onChange('')
            e.currentTarget.blur()
          }
          // Jump into the tree (first match while searching).
          if (e.key === 'Enter' || e.key === 'ArrowDown') {
            const first =
              treeRef.current?.querySelector<HTMLElement>('[data-tree-item]')
            if (first) {
              e.preventDefault()
              first.focus()
            }
          }
        }}
      />
      {!value.trim() && (
        <InputGroupAddon align="inline-end">
          <ShortcutKey id="global.search" className="max-lg:hidden" />
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

/**
 * A tree app with nothing in it yet: what goes here, and the two ways to
 * start (a new item, a folder), the same in every app.
 */
export function EmptyTree({
  icon,
  title,
  description,
  newLabel,
  onNew,
  onNewFolder,
}: {
  icon: ReactNode
  title: string
  description: ReactNode
  /** "New note" */
  newLabel: string
  onNew: () => void
  onNewFolder: () => void
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onNew}>
            <PlusIcon data-icon="inline-start" />
            {newLabel}
            <ShortcutKey id="tree.new" className="max-lg:hidden" />
          </Button>
          <Button variant="outline" onClick={onNewFolder}>
            <FolderPlusIcon data-icon="inline-start" />
            New folder
          </Button>
        </div>
      </EmptyContent>
    </Empty>
  )
}

/** A search (or filter) that found nothing, with a way back. */
export function NoMatches({
  children,
  onClear,
  className,
}: {
  /** What was looked for: "Nothing matches “x”." */
  children: ReactNode
  onClear?: () => void
  className?: string
}) {
  return (
    <Empty className={cn(className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
        <EmptyTitle>No matches</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
      {onClear && (
        <EmptyContent>
          <Button variant="outline" onClick={onClear}>
            Clear search
            <ShortcutKey id="tree.clearSearch" className="max-lg:hidden" />
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}

/** Desktop: one folder at a time as a grid of tiles (the default) or the
 * whole tree. Not on phones (always the grid). Kept in this browser. `v`
 * switches (`folders.layout`), unless `keys` is off (Tasks: its `v` is
 * folders / one list). */
export function FolderLayoutToggle({ keys = true }: { keys?: boolean }) {
  const layout = useUi((s) => s.folderLayout)
  const setLayout = useUi((s) => s.setFolderLayout)
  const keyLabel = useShortcutLabels()
  useEffect(() => {
    if (!keys) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isShortcut(e, 'folders.layout')) return
      // Not with a dialog / menu open, nor on phones (always the grid).
      if (overlayOpen() || !matchMedia('(min-width: 1024px)').matches) return
      e.preventDefault()
      const ui = useUi.getState()
      ui.setFolderLayout(ui.folderLayout === 'grid' ? 'tree' : 'grid')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [keys])
  const key = keys ? ` (${keyLabel('folders.layout')})` : ''
  return (
    <ButtonGroup aria-label="Folder view" className="max-lg:hidden">
      <Hint label={`Grid: one folder at a time${key}`}>
        <Button
          variant={layout === 'grid' ? 'secondary' : 'outline'}
          size="icon"
          aria-label="Grid"
          aria-pressed={layout === 'grid'}
          onClick={() => setLayout('grid')}
        >
          <LayoutGridIcon />
        </Button>
      </Hint>
      <Hint label={`Tree: every folder${key}`}>
        <Button
          variant={layout === 'tree' ? 'secondary' : 'outline'}
          size="icon"
          aria-label="Tree"
          aria-pressed={layout === 'tree'}
          onClick={() => setLayout('tree')}
        >
          <FolderTreeIcon />
        </Button>
      </Hint>
    </ButtonGroup>
  )
}
