import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

// What each app's page was showing, kept in the browser outside the routes,
// so leaving an app and coming back finds it as it was: the tree's search
// box, the folder open in its phone grid, the Calendar's month and whose
// strips it shows. (Expanded folders,
// the Tasks view, … have their own localStorage keys already.)
//
// Only `calendarScope`, `calendarView`, `calendarStep` and `folderLayout`
// outlive a reload (localStorage);
// the rest is for this visit.

export type CalendarScope = 'all' | 'this'

/** The Calendar: the month of strips, or one day's planner. */
export type CalendarView = 'month' | 'day'

/** The folder apps on desktop: one folder at a time as a grid of tiles
 * (the default, like phones), or the whole tree. Phones always grid. */
export type FolderLayout = 'grid' | 'tree'

/** Notes' quick lists: on a phone one at a time. */
export type QuickNotesList = 'recent' | 'popular'

type SetStateAction<T> = T | ((prev: T) => T)

type UiState = {
  /** Each app's tree search, by app (`bookmarks`, `notes`, …). */
  queries: Record<string, string>
  /** The folder each app's phone grid last showed (null = top level), to
   * go back to it when the app is switched to (`restoreFolder`). */
  explorerFolders: Record<string, number | null>
  /** The month the Calendar shows (`YYYY-MM-01`), once moved. */
  calendarMonth: string | null
  /** The Calendar: every profile's strips and tasks, or this profile's. */
  calendarScope: CalendarScope
  calendarView: CalendarView
  /** The day the planner shows (`YYYY-MM-DD`), once moved; else today. */
  calendarDay: string | null
  /** The planner's step in minutes (15 by default). */
  calendarStep: number
  folderLayout: FolderLayout
  quickNotes: QuickNotesList
  setQuery: (app: string, query: string) => void
  setExplorerFolder: (app: string, folder: number | null) => void
  setCalendarMonth: (month: string) => void
  setCalendarScope: (scope: CalendarScope) => void
  setCalendarView: (view: CalendarView) => void
  setCalendarDay: (day: string | null) => void
  setCalendarStep: (step: number) => void
  setFolderLayout: (layout: FolderLayout) => void
  setQuickNotes: (list: QuickNotesList) => void
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      queries: {},
      explorerFolders: {},
      calendarMonth: null,
      calendarScope: 'all',
      calendarView: 'month',
      calendarDay: null,
      calendarStep: 15,
      folderLayout: 'grid',
      quickNotes: 'recent',
      setQuery: (app, query) =>
        set((s) => ({ queries: { ...s.queries, [app]: query } })),
      setExplorerFolder: (app, folder) =>
        set((s) =>
          s.explorerFolders[app] === folder
            ? s
            : { explorerFolders: { ...s.explorerFolders, [app]: folder } },
        ),
      setCalendarMonth: (calendarMonth) => set({ calendarMonth }),
      setCalendarScope: (calendarScope) => set({ calendarScope }),
      setCalendarView: (calendarView) => set({ calendarView }),
      setCalendarDay: (calendarDay) => set({ calendarDay }),
      setCalendarStep: (calendarStep) => set({ calendarStep }),
      setFolderLayout: (folderLayout) => set({ folderLayout }),
      setQuickNotes: (quickNotes) => set({ quickNotes }),
    }),
    {
      name: 'ui',
      storage: createJSONStorage(() => localStorage),
      // Read once hydrated (AppShell in __root.tsx).
      skipHydration: true,
      partialize: (s) => ({
        calendarScope: s.calendarScope,
        calendarView: s.calendarView,
        calendarStep: s.calendarStep,
        folderLayout: s.folderLayout,
      }),
    },
  ),
)

/** An app's tree search, like `useState('')` but kept across app switches. */
export function useTreeQuery(app: string) {
  const query = useUi((s) => s.queries[app] ?? '')
  const set = useUi((s) => s.setQuery)
  const setQuery = (next: SetStateAction<string>) =>
    set(
      app,
      typeof next === 'function'
        ? next(useUi.getState().queries[app] ?? '')
        : next,
    )
  return [query, setQuery] as const
}
