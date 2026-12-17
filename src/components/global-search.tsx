import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { AtSignIcon, FolderIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  usePhone,
} from '@/components/responsive-dialog'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Spinner } from '@/components/ui/spinner'
import { useVisibleApps } from '@/hooks/use-visible-apps'
import { useProfileRecents, useRecordOpen } from '@/stores/recents'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { rememberConversation } from '@/lib/chat'
import { requestOpen } from '@/lib/global-search'
import { mentionInJarvis } from '@/lib/jarvis-mention'
import { REFERENCE_TYPES, formatReference } from '@/lib/references'
import { MOD_LABEL } from '@/lib/shortcuts'
import type { SearchApp, SearchResult } from '@/lib/global-search'
import { cn } from '@/lib/utils'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { globalSearch } from '@/server/search.functions'
import { Hint } from '@/components/hint'

type Entry = SearchResult & { app: SearchApp }

/** The `@type(Name#id)` reference to an item, for Jarvis's prompt; null for
 * folders and passwords (no references). */
function mentionOf(entry: Entry) {
  if (entry.kind !== 'item') return null
  const type = REFERENCE_TYPES.find((t) => t.app === entry.app)?.type
  return type ? formatReference(type, entry.label, entry.id) : null
}

const DEBOUNCE_MS = 150
/** How many recently opened things lead the list while the box is empty. */
const RECENT_LIMIT = 8

/** `value`, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

/**
 * Search across every app's folders and items (`z`, or the header's search
 * button). The server does the matching and sends at most 20 folders and 20
 * items per app (the latest edited while the search is empty), refined as
 * you type. Picking a link opens it in a new tab; anything else switches to
 * its app and opens it there (a folder is revealed in the tree).
 * Ctrl+Enter (or the row's @ button) mentions the item in Jarvis's prompt
 * instead: its reference goes into the box on screen (else a new chat).
 */
export function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const phone = usePhone()
  // A hidden app's results aren't listed (Settings → Apps).
  const apps = useVisibleApps()
  const { data: jarvis = false } = useQuery(assistantEnabledQueryOptions)
  const [query, setQuery] = useState('')
  // The highlighted row (cmdk's value), for Ctrl+Enter.
  const [active, setActive] = useState('')
  const search = useDebounced(query.trim(), DEBOUNCE_MS)
  // What was opened lately (this profile, shown apps), first while the box
  // is empty.
  const recordOpen = useRecordOpen()
  const allRecents = useProfileRecents()
  const recents = useMemo(
    () =>
      query.trim()
        ? []
        : allRecents
            .filter((r) => apps.some((app) => app.path === `/${r.app}`))
            .slice(0, RECENT_LIMIT),
    [query, allRecents, apps],
  )
  const results = useQuery({
    queryKey: ['search', search],
    queryFn: () => globalSearch({ data: { query: search } }),
    enabled: open,
    // Keep showing the last results while the next ones load.
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

  const groups = useMemo(() => {
    const out: Record<SearchApp, Array<Entry>> = {
      bookmarks: [],
      notes: [],
      tasks: [],
      contacts: [],
      passwords: [],
    }
    if (!results.data) return out
    for (const app of Object.keys(out) as Array<SearchApp>) {
      out[app] = results.data[app].map((r) => ({ ...r, app }))
    }
    return out
  }, [results.data])

  // Acted on once the dialog is gone, and the dialog doesn't hand focus back
  // to what opened it (the app opens or focuses the pick). The flag is only
  // reset once it has opened again: Base UI may restore focus after
  // onOpenChangeComplete.
  const picked = useRef<Entry | null>(null)
  const mention = useRef<string | null>(null)
  const returnFocus = useRef(true)
  // The field gets the focus on open, touch too (Base UI focuses the popup
  // itself for a touch open, e.g. the phone's swipe up on the bottom bar).
  const inputRef = useRef<HTMLInputElement>(null)
  const mentionEntry = (entry: Entry) => {
    const text = mentionOf(entry)
    if (!jarvis || !text) return
    mention.current = text
    returnFocus.current = false
    onOpenChange(false)
  }
  const pick = (entry: Entry) => {
    recordOpen({
      app: entry.app,
      kind: entry.kind,
      id: entry.id,
      label: entry.label,
      path: entry.path,
      url: entry.url,
    })
    if (entry.url) {
      // Right away: popup blockers only allow it during the click / key.
      window.open(entry.url, '_blank', 'noreferrer')
    } else {
      picked.current = entry
      returnFocus.current = false
    }
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) returnFocus.current = true
        if (!isOpen) setQuery('')
        const text = mention.current
        if (!isOpen && text) {
          mention.current = null
          // The prompt on screen takes it; with none (Chat between two
          // widths, a closed field…) a new chat does.
          setTimeout(() => {
            if (mentionInJarvis(text)) return
            rememberConversation(null)
            void navigate({ to: '/chat', search: {} })
          })
          return
        }
        const entry = picked.current
        if (isOpen || !entry) return
        picked.current = null
        // After the popup has unmounted and any focus handling is done.
        setTimeout(() => {
          requestOpen({ app: entry.app, kind: entry.kind, id: entry.id })
          void navigate({ to: `/${entry.app}` })
        })
      }}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>Search everything</DialogTitle>
        <DialogDescription>
          Find any folder, bookmark, note, task, contact or password.
        </DialogDescription>
      </DialogHeader>
      {/* On phones a drawer (easy to reach), its list filling it. */}
      <DialogContent
        className={
          phone
            ? 'flex flex-col gap-0 overflow-hidden p-0 pb-[env(safe-area-inset-bottom)]'
            : 'top-1/3 translate-y-0 overflow-hidden rounded-xl! p-0 sm:max-w-lg'
        }
        phoneClassName="h-[75dvh]"
        showCloseButton={false}
        initialFocus={inputRef}
        finalFocus={() => returnFocus.current}
      >
        {/* The server filters and ranks; cmdk only handles the keys. */}
        <Command
          className="max-lg:min-h-0 max-lg:flex-1"
          shouldFilter={false}
          value={active}
          onValueChange={setActive}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
            const entry =
              recents.find((x) => `recent:${entryValue(x)}` === active) ??
              Object.values(groups)
                .flat()
                .find((x) => entryValue(x) === active)
            if (!entry || !mentionOf(entry)) return
            e.preventDefault()
            mentionEntry(entry)
          }}
        >
          <CommandInput
            ref={inputRef}
            placeholder={
              phone
                ? 'Search everything…'
                : 'Search bookmarks, notes, tasks, contacts and passwords…'
            }
            enterKeyHint="go"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-96 max-lg:max-h-none max-lg:flex-1">
            <CommandEmpty>
              {results.isPending || query.trim() !== search ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner />
                  Searching…
                </span>
              ) : (
                'Nothing found.'
              )}
            </CommandEmpty>
            {recents.length > 0 && (
              <CommandGroup heading="Recent">
                {recents.map((entry) => (
                  <SearchItem
                    key={`${entry.app}:${entry.kind}:${entry.id}`}
                    value={`recent:${entryValue(entry)}`}
                    entry={entry}
                    icon={
                      entry.kind === 'folder'
                        ? FolderIcon
                        : (apps.find((app) => app.path === `/${entry.app}`)
                            ?.icon ?? FolderIcon)
                    }
                    onSelect={() => pick(entry)}
                    onMention={
                      jarvis && mentionOf(entry)
                        ? () => mentionEntry(entry)
                        : undefined
                    }
                  />
                ))}
              </CommandGroup>
            )}
            {apps.map((app) => {
              const key = app.path.slice(1) as SearchApp
              // Apps with nothing to search (Chat) have no group.
              const entries = Object.hasOwn(groups, key) ? groups[key] : []
              if (!entries.length) return null
              return (
                <CommandGroup key={key} heading={app.name}>
                  {entries.map((entry) => (
                    <SearchItem
                      key={`${entry.kind}:${entry.id}`}
                      entry={entry}
                      icon={entry.kind === 'folder' ? FolderIcon : app.icon}
                      onSelect={() => pick(entry)}
                      onMention={
                        jarvis && mentionOf(entry)
                          ? () => mentionEntry(entry)
                          : undefined
                      }
                    />
                  ))}
                </CommandGroup>
              )
            })}
          </CommandList>
          {jarvis && (
            <p className="flex items-center justify-end gap-1.5 border-t px-3 py-2 text-xs text-muted-foreground max-lg:hidden">
              <Kbd>{MOD_LABEL}</Kbd>
              <Kbd>Enter</Kbd>
              mentions it in {ASSISTANT_NAME}
            </p>
          )}
        </Command>
      </DialogContent>
    </Dialog>
  )
}

const entryValue = (entry: Entry) => `${entry.app}:${entry.kind}:${entry.id}`

function SearchItem({
  entry,
  value,
  icon: Icon,
  onSelect,
  onMention,
}: {
  entry: Entry
  /** cmdk's value, when not `entryValue` (the Recent group's copies). */
  value?: string
  icon: LucideIcon
  onSelect: () => void
  /** Put its reference in Jarvis's prompt (items only, with Jarvis on). */
  onMention?: () => void
}) {
  return (
    <CommandItem
      value={value ?? entryValue(entry)}
      onSelect={onSelect}
      className="max-lg:min-h-11"
    >
      <Icon />
      {/* One full-width row, so the path sits at the right edge (the item's
          hidden check icon would otherwise split the space with it). */}
      <span className="flex min-w-0 flex-1 items-center justify-between gap-4">
        <span
          className={cn(
            'truncate',
            entry.done && 'text-muted-foreground line-through',
          )}
        >
          {entry.label}
        </span>
        {entry.path && (
          <span className="max-w-1/2 shrink-0 truncate text-xs text-muted-foreground">
            {entry.path}
          </span>
        )}
      </span>
      {onMention && (
        <Hint label={`Mention in ${ASSISTANT_NAME}`}>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Mention in ${ASSISTANT_NAME}`}
            className="-my-1 opacity-0 group-hover/command-item:opacity-100 group-data-selected/command-item:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            // Not a pick of the row.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onMention()
            }}
          >
            <AtSignIcon />
          </Button>
        </Hint>
      )}
    </CommandItem>
  )
}
