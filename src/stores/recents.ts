import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { SearchApp, SearchResult } from '@/lib/global-search'
import { databasesQueryOptions } from '@/server/databases.functions'

// What was opened lately, for the global search to list first ("Recent",
// while its box is empty): a note, task, contact or password whose details
// opened, a link opened, any pick from the search itself. Kept in this
// browser (localStorage `recents`), per profile (ids are the profile's
// own), with the name and folder path it had then.

export type Recent = SearchResult & {
  app: SearchApp
  /** The profile it's in: a remote database's id, or `local`. */
  profile: string
  at: number
}

/** Kept per profile; the search shows fewer. */
const MAX_PER_PROFILE = 30

type RecentsState = {
  recents: Array<Recent>
  add: (entry: Omit<Recent, 'at'>) => void
}

export const useRecents = create<RecentsState>()(
  persist(
    (set) => ({
      recents: [],
      add: (entry) =>
        set((s) => {
          const same = (r: Recent) =>
            r.profile === entry.profile &&
            r.app === entry.app &&
            r.kind === entry.kind &&
            r.id === entry.id
          const rest = s.recents.filter((r) => !same(r))
          const mine = rest.filter((r) => r.profile === entry.profile)
          // Drop this profile's oldest beyond the limit.
          const drop = new Set(mine.slice(MAX_PER_PROFILE - 1))
          return {
            recents: [
              { ...entry, at: Date.now() },
              ...rest.filter((r) => !drop.has(r)),
            ],
          }
        }),
    }),
    {
      name: 'recents',
      storage: createJSONStorage(() => localStorage),
      // Read once hydrated (AppShell in __root.tsx).
      skipHydration: true,
    },
  ),
)

/** The profile in use, as recents key it. */
function useProfileKey() {
  const { data } = useQuery(databasesQueryOptions)
  return data ? String(data.activeId ?? 'local') : null
}

/** This profile's recents, newest first. */
export function useProfileRecents() {
  const profile = useProfileKey()
  const recents = useRecents((s) => s.recents)
  return useMemo(
    () => (profile ? recents.filter((r) => r.profile === profile) : []),
    [recents, profile],
  )
}

/** Records an opening in this profile's recents. */
export function useRecordOpen() {
  const profile = useProfileKey()
  const add = useRecents((s) => s.add)
  return (entry: SearchResult & { app: SearchApp }) => {
    if (profile) add({ ...entry, profile })
  }
}

/** Records `entry` each time it's shown (an item's details opening). */
export function useRecordView(
  entry: (SearchResult & { app: SearchApp }) | null,
) {
  const record = useRecordOpen()
  const key = entry ? `${entry.app}:${entry.id}` : null
  useEffect(() => {
    if (entry) record(entry)
    // Once per item shown (its key), not on every re-render.
  }, [key])
}
