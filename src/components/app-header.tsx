import {
  FolderPlusIcon,
  KeyboardIcon,
  PlusIcon,
  SearchIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { AppNav, useCurrentApp } from '@/components/app-nav'
import { Hint } from '@/components/hint'
import { ProfileButton } from '@/components/profile-switcher'
import { ShortcutKey } from '@/components/shortcut-key'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { useShortcutLabel } from '@/lib/shortcuts'
import type { ShortcutId } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'

/** Header buttons that show only their icon below `lg` (phones, folds, upright tablets). */
export const ICON_ON_PHONES = 'max-lg:w-8 max-lg:p-0!'

/**
 * Every app's header, so they all look and sit alike: the app navbar
 * (desktop; on phones the apps are at the bottom), the app's own actions
 * (`actions`: New folder, New <item>, …), then the shared tools — the
 * global search, any app tools (`tools`), the app's ⋮ `menu`, shortcuts
 * help, theme and profile — as one `ButtonGroup`. On phones it stacks:
 * the actions and the tools spread edge to edge, and `children` (a row of
 * its own, like Calendar's month) goes under them. Phones also get the
 * app's name as a large title under the buttons, like a phone app's
 * (`title={false}` where the page has its own, e.g. Calendar's month).
 */
export function AppHeader({
  actions,
  extra,
  tools,
  menu,
  onSearch,
  onHelp,
  title = true,
  children,
}: {
  /** The app's own buttons, at the left of the action row. */
  actions?: ReactNode
  /** Buttons standing just before the tools group (Calendar's profiles). */
  extra?: ReactNode
  /** Buttons inside the tools group, after the search (Tasks' calendar). */
  tools?: ReactNode
  /** The app's ⋮ menu. */
  menu: ReactNode
  onSearch: () => void
  onHelp: () => void
  /** The app's name as a title on phones (false: the page has its own). */
  title?: boolean
  /** A row of its own: between the navbar and the actions on desktop, last on phones. */
  children?: ReactNode
}) {
  const app = useCurrentApp()
  const searchKey = useShortcutLabel('global.globalSearch')
  const helpKey = useShortcutLabel('global.help')

  return (
    // On phones every button is finger-sized (h-9, at least as wide).
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-lg:flex-col max-lg:items-stretch max-lg:[&_[data-slot=button]]:h-9 max-lg:[&_[data-slot=button]]:min-w-9">
      <AppNav />
      {title && app && (
        <h1 className="order-1 text-2xl font-semibold tracking-tight lg:hidden">
          {app.name}
        </h1>
      )}
      {children && (
        <div className="flex items-center gap-3 max-lg:order-last max-lg:justify-between">
          {children}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">{actions}</div>
        <div className="flex items-center gap-2">
          {extra}
          <ButtonGroup aria-label="Tools">
            <Hint label={`Search everything (${searchKey})`}>
              <Button
                variant="outline"
                size="icon"
                aria-label="Search everything"
                onClick={onSearch}
              >
                <SearchIcon />
              </Button>
            </Hint>
            {tools}
            {menu}
            {/* Keys are a desktop thing: not on phones. */}
            <Hint label={`Keyboard shortcuts (${helpKey})`}>
              <Button
                variant="outline"
                size="icon"
                aria-label="Keyboard shortcuts"
                className="max-lg:hidden"
                onClick={onHelp}
              >
                <KeyboardIcon />
              </Button>
            </Hint>
            <ThemeToggle />
            <ProfileButton />
          </ButtonGroup>
        </div>
      </div>
    </header>
  )
}

/** The header's New folder: labelled on desktop, just the icon on phones. */
export function NewFolderButton({
  onClick,
  disabled,
}: {
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      variant="outline"
      aria-label="New folder"
      className={ICON_ON_PHONES}
      disabled={disabled}
      onClick={onClick}
    >
      <FolderPlusIcon data-icon="inline-start" />
      <span className="max-lg:hidden">Folder</span>
      <ShortcutKey id="global.newFolder" className="max-lg:hidden" />
    </Button>
  )
}

/**
 * The header's New <item> (Add in Finances): a filled + at every width,
 * its name and key in a hint.
 */
export function NewItemButton({
  label,
  shortcut,
  onClick,
  disabled,
}: {
  label: string
  shortcut: ShortcutId
  onClick: () => void
  disabled?: boolean
}) {
  const key = useShortcutLabel(shortcut)
  return (
    <Hint label={`${label} (${key})`}>
      <Button
        aria-label={label}
        size="icon"
        disabled={disabled}
        onClick={onClick}
      >
        <PlusIcon />
      </Button>
    </Hint>
  )
}

/** A labelled header button (Advice, New chat): the label hides on phones. */
export function HeaderButton({
  icon,
  label,
  shortcut,
  onClick,
  disabled,
  variant = 'outline',
  className,
}: {
  icon: ReactNode
  label: string
  shortcut?: ShortcutId
  onClick: () => void
  disabled?: boolean
  variant?: 'default' | 'outline'
  className?: string
}) {
  return (
    <Button
      variant={variant}
      aria-label={label}
      className={cn(ICON_ON_PHONES, className)}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span className="max-lg:hidden">{label}</span>
      {shortcut && <ShortcutKey id={shortcut} className="max-lg:hidden" />}
    </Button>
  )
}
