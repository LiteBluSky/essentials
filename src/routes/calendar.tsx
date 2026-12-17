import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { addDays, addMonths, format, startOfMonth } from 'date-fns'
import { CalendarClockIcon, LayersIcon } from 'lucide-react'
import { z } from 'zod'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { AppHeader } from '@/components/app-header'
import { MonthSwitcher } from '@/components/month-switcher'
import { AssistantBox } from '@/components/assistant-box'
import { CalendarMenu } from '@/components/calendar/calendar-menu'
import {
  BlockDialog,
  DeleteBlockDialog,
} from '@/components/calendar/block-dialog'
import type { BlockEditor } from '@/components/calendar/block-dialog'
import { DayPlanner, hourHeight } from '@/components/calendar/day-planner'
import { DAY_MINUTES, snap } from '@/lib/calendar/blocks'
import {
  DeleteStripDialog,
  EventDialog,
} from '@/components/calendar/event-dialog'
import type { EventEditor } from '@/components/calendar/event-dialog'
import { DAY_KEY_ALIASES, sendDayKey } from '@/components/calendar/day-keys'
import { DayMenu } from '@/components/calendar/day-menu'
import type { DayMenuAt } from '@/components/calendar/day-menu'
import { MonthGrid } from '@/components/calendar/month-grid'
import { ShortcutsDialog } from '@/components/calendar/shortcuts-dialog'
import {
  BlockMenu,
  StripMenu,
  TaskStripMenu,
} from '@/components/calendar/strip-menu'
import { StripsDialog } from '@/components/calendar/strips-dialog'
import { CalendarTaskDialog } from '@/components/calendar/task-dialog'
import type { EditorState as TaskEditorState } from '@/components/tasks/editor'
import { GlobalSearch } from '@/components/global-search'
import { useGlobalSearchRequest } from '@/hooks/use-global-search'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useStripEdit } from '@/hooks/calendar/use-strip-edit'
import { useCompleteTask } from '@/hooks/tasks/use-complete-task'
import { useSetDue } from '@/hooks/tasks/use-set-due'
import { dueOn, taskTone } from '@/lib/tasks/tree'
import { useHydrated } from '@/hooks/use-hydrated'
import { byStart, isoDay, orderedRange, parseDay } from '@/lib/calendar/layout'
import type { CalendarProfile, Strip } from '@/lib/calendar/layout'
import { APP_NAME } from '@/lib/config'
import type { CalendarBlock, CalendarEvent } from '@/db/schema'
import type { CalendarColor } from '@/lib/calendar/colors'
import { toast } from '@/components/ui/toast'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import {
  calendarQueryOptions,
  otherCalendarsQueryOptions,
  updateBlock,
} from '@/server/calendar.functions'
import { databasesQueryOptions } from '@/server/databases.functions'
import { useOpenInProfile } from '@/hooks/use-open-in-profile'
import { useUi } from '@/stores/ui'
import { tasksTreeQueryOptions } from '@/server/tasks.functions'
import { isShortcut, shortcutKey, useShortcutLabels } from '@/lib/shortcuts'
import { dropTouchClick } from '@/lib/touch-click'
import { Hint } from '@/components/hint'
import { cn } from '@/lib/utils'

// The Calendar app: a month of coloured strips, each over a day or a range
// of days (no times, no reminders), plus the tasks with a due date on their
// day. Strips are made by picking days on the grid: drag over them (or
// click one) with a mouse; with a finger, tap the first day, then the last.
// A strip is dragged to move it, its ends (once selected) to resize it, and
// right click / a long hold opens its menu (use-strip-edit.ts). A task
// opens in Tasks. Fills the whole page.
export const Route = createFileRoute('/calendar')({
  // `?day=YYYY-MM-DD` (+ `&task=<id>`), from Tasks' "Show in Calendar":
  // open on that day's month, the day (or the task's strip) focused. Then
  // dropped from the URL.
  validateSearch: z.object({
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
    task: z.number().int().positive().optional().catch(undefined),
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(calendarQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      // The phones' dock shows the database in use on every page.
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Calendar · ${APP_NAME}` }] }),
  component: CalendarPage,
})

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

/** A range being picked: by dragging, with Enter then moving, or (touch)
 * its first day tapped, waiting for the last. */
type Selection = {
  anchor: string
  focus: string
  by: 'pointer' | 'key' | 'touch'
}

/** The day of the focused day button, if one has focus. */
function focusedDay() {
  const cell = document.activeElement?.closest('td[data-day]')
  return cell?.getAttribute('data-day') ?? null
}

function focusDayButton(day: string) {
  document
    .querySelector<HTMLButtonElement>(`td[data-day="${day}"] button`)
    ?.focus()
}

function CalendarPage() {
  const keyLabel = useShortcutLabels()
  const navigate = useNavigate()
  const { data } = useSuspenseQuery(calendarQueryOptions)
  // Days are the browser's (timezone), so the grid renders once hydrated.
  const hydrated = useHydrated()
  // The month shown, kept across app switches (stores/ui.ts).
  const storedMonth = useUi((s) => s.calendarMonth)
  const month = useMemo(
    () => (storedMonth ? parseDay(storedMonth) : startOfMonth(new Date())),
    [storedMonth],
  )
  const setMonth = (next: Date | ((m: Date) => Date)) => {
    const { calendarMonth, setCalendarMonth } = useUi.getState()
    const current = calendarMonth
      ? parseDay(calendarMonth)
      : startOfMonth(new Date())
    setCalendarMonth(
      isoDay(startOfMonth(typeof next === 'function' ? next(current) : next)),
    )
  }

  // Every profile's strips and tasks, or just this one's (`P`, or the
  // header's layers button; only with other profiles set up).
  const scope = useUi((s) => s.calendarScope)
  const { data: profiles } = useQuery(databasesQueryOptions)
  const hasOthers = (profiles?.databases.length ?? 0) > 0
  const showOthers = hasOthers && scope === 'all'
  const { data: others = [] } = useQuery({
    ...otherCalendarsQueryOptions,
    enabled: showOthers,
  })
  const toggleScope = () =>
    useUi.getState().setCalendarScope(scope === 'all' ? 'this' : 'all')
  const openInProfile = useOpenInProfile()

  const [selection, setSelection] = useState<Selection | null>(null)
  const selectionRef = useRef(selection)
  selectionRef.current = selection

  const [editor, setEditor] = useState<EventEditor | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  useGlobalSearchRequest(() => setSearchOpen(true))
  const [settingsOpen, setSettingsOpen] = useState(false)
  // `i`: every strip in a list. Editing / deleting from it comes back to it.
  const [listOpen, setListOpen] = useState(false)
  const backToList = useRef(false)
  const [toDelete, setToDelete] = useState<CalendarEvent | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  // A task's strip: the task's own dialog, here.
  const queryClient = useQueryClient()
  const [taskEditor, setTaskEditor] = useState<TaskEditorState | null>(null)
  const [taskOpen, setTaskOpen] = useState(false)
  // A day's menu: new strip / new task / that day's tasks.
  const [dayMenu, setDayMenu] = useState<DayMenuAt | null>(null)
  // The day planner (`v`): one day's times, with its time blocks.
  const view = useUi((s) => s.calendarView)
  const plannerMinutes = useUi((s) => s.calendarStep)
  const storedDay = useUi((s) => s.calendarDay)
  const plannerDay = storedDay ?? isoDay(new Date())
  const plannerRef = useRef<HTMLDivElement>(null)
  const [blockEditor, setBlockEditor] = useState<BlockEditor | null>(null)
  const [blockOpen, setBlockOpen] = useState(false)
  // The block showing its handles; one asked to be deleted (`d`).
  const [selectedBlock, setSelectedBlock] = useState<number | null>(null)
  const [blockToDelete, setBlockToDelete] = useState<CalendarBlock | null>(null)
  const [blockDeleteOpen, setBlockDeleteOpen] = useState(false)
  const [blockMenu, setBlockMenu] = useState<{
    block: CalendarBlock
    x: number
    y: number
  } | null>(null)
  const dialogOpen =
    blockMenu !== null ||
    blockOpen ||
    blockDeleteOpen ||
    dayMenu !== null ||
    editorOpen ||
    taskOpen ||
    helpOpen ||
    searchOpen ||
    settingsOpen ||
    listOpen ||
    deleteOpen

  const editEvent = (event: CalendarEvent) => {
    setEditor({ mode: 'edit', event })
    setEditorOpen(true)
  }

  /** The day planner on `day` (null: back to the month, on that day's). */
  const openPlanner = (day: string) => {
    const ui = useUi.getState()
    ui.setCalendarDay(day)
    ui.setCalendarView('day')
  }
  const toggleView = () => {
    const ui = useUi.getState()
    if (ui.calendarView === 'day') {
      // Back to the month the planner's day is in.
      setMonth(startOfMonth(parseDay(plannerDay)))
      ui.setCalendarView('month')
    } else openPlanner(focusedDay() ?? isoDay(new Date()))
  }
  const plannerStep = (days: number) => {
    setSelectedBlock(null)
    useUi.getState().setCalendarDay(isoDay(addDays(parseDay(plannerDay), days)))
  }
  const editBlock = (block: CalendarBlock) => {
    setSelectedBlock(null)
    setBlockEditor({ mode: 'edit', block })
    setBlockOpen(true)
  }
  /** Resized / moved / recoloured on the grid: shown at once, then saved. */
  const patchBlock = (
    block: CalendarBlock,
    patch: Partial<Pick<CalendarBlock, 'startMinute' | 'endMinute' | 'color'>>,
  ) => {
    const next = { ...block, ...patch }
    queryClient.setQueryData(
      calendarQueryOptions.queryKey,
      (old) =>
        old && {
          ...old,
          blocks: old.blocks.map((b) => (b.id === block.id ? next : b)),
        },
    )
    void updateBlock({
      data: {
        id: next.id,
        title: next.title,
        color: next.color as CalendarColor,
        day: next.day,
        startMinute: next.startMinute,
        endMinute: next.endMinute,
        remindMinutes: next.remindMinutes,
      },
    })
      .catch((error: unknown) =>
        toast.add({
          title: "Couldn't save the time block",
          description: error instanceof Error ? error.message : undefined,
          type: 'error',
        }),
      )
      .finally(
        () => void queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      )
  }
  const askDeleteBlock = (block: CalendarBlock) => {
    setBlockToDelete(block)
    setBlockDeleteOpen(true)
  }
  const dayBlocks = useMemo(
    () => data.blocks.filter((b) => b.day === plannerDay),
    [data.blocks, plannerDay],
  )
  const newBlock = (start: number, end: number) => {
    setBlockEditor({ mode: 'new', day: plannerDay, start, end })
    setBlockOpen(true)
  }
  /** `a` in the planner: a block of an hour at the next step (from now
   * today, else from 9:00), after any block already there. */
  const newBlockByKey = () => {
    const today = plannerDay === isoDay(new Date())
    const now = new Date()
    let start = today
      ? snap(
          now.getHours() * 60 + now.getMinutes() + plannerMinutes - 1,
          plannerMinutes,
        )
      : 9 * 60
    for (const b of [...dayBlocks].sort(
      (x, y) => x.startMinute - y.startMinute,
    )) {
      if (b.startMinute <= start && b.endMinute > start) start = b.endMinute
    }
    start = Math.min(start, DAY_MINUTES - plannerMinutes)
    newBlock(start, Math.min(DAY_MINUTES, start + Math.max(plannerMinutes, 60)))
  }
  // Tasks' own: ticking one off, and moving it to another day.
  const completeTask = useCompleteTask()
  const setDue = useSetDue()
  const tasksById = useMemo(
    () => new Map(data.tasks.map((t) => [t.id, t])),
    [data.tasks],
  )
  // Moving / resizing / selecting strips, and their menu. A task's strip
  // is dragged to another day (its time kept).
  const stripEdit = useStripEdit({
    events: data.events,
    onEdit: editEvent,
    tasks: data.tasks,
    onOpenTask: (task) => openTask(task.id),
    onMoveTask: (task, day) => setDue(task, dueOn(parseDay(day), task.dueAt)),
  })
  const eventsById = useMemo(
    () => new Map(data.events.map((e) => [e.id, e])),
    [data.events],
  )
  const selectedEvent =
    stripEdit.selectedId === null
      ? undefined
      : eventsById.get(stripEdit.selectedId)
  const { preview } = stripEdit

  const strips = useMemo<Array<Strip>>(() => {
    const events: Array<Strip> = data.events.map((event) => {
      // A strip being dragged is laid out where it would land.
      const moved =
        preview?.kind === 'event' && preview.id === event.id ? preview : null
      return {
        key: `event-${event.id}`,
        kind: 'event',
        id: event.id,
        title: event.title,
        start: moved?.start ?? event.startDay,
        end: moved?.end ?? event.endDay,
        color: event.color,
      }
    })
    // The day planner's time blocks, on their day (they're moved there).
    const blocks: Array<Strip> = data.blocks.map((block) => ({
      key: `block-${block.id}`,
      kind: 'block',
      id: block.id,
      title: block.title,
      start: block.day,
      end: block.day,
      color: block.color,
      minute: block.startMinute,
      endMinute: block.endMinute,
    }))
    if (!hydrated) return [...events, ...blocks]
    const now = new Date()
    const tasks: Array<Strip> = data.tasks.map((task) => {
      const moved = preview?.kind === 'task' && preview.id === task.id
      const day = moved ? preview.start : isoDay(task.dueAt)
      const tone = taskTone({ ...task, createdAt: task.dueAt }, now)
      return {
        key: `task-${task.id}`,
        kind: 'task',
        id: task.id,
        title: task.title,
        start: day,
        end: day,
        done: task.completedAt !== null,
        tone: tone === 'due' || tone === 'overdue' ? tone : undefined,
      }
    })
    // Other profiles': drawn alike, marked with the profile (month-grid).
    const elsewhere: Array<Strip> = !showOthers
      ? []
      : others.flatMap((other) => {
          const profile: CalendarProfile = { id: other.id, name: other.name }
          const tag = `p${other.id ?? 'local'}`
          return [
            ...other.events.map((event): Strip => ({
              key: `${tag}-event-${event.id}`,
              kind: 'event',
              id: event.id,
              title: event.title,
              start: event.startDay,
              end: event.endDay,
              color: event.color,
              profile,
            })),
            ...other.tasks.map((task): Strip => {
              const day = isoDay(new Date(task.dueAt))
              return {
                key: `${tag}-task-${task.id}`,
                kind: 'task',
                id: task.id,
                title: task.title,
                start: day,
                end: day,
                done: task.completedAt !== null,
                profile,
              }
            }),
          ]
        })
    return [...events, ...blocks, ...tasks, ...elsewhere]
  }, [data, hydrated, preview, showOthers, others])

  const openNew = (from: string, to: string) => {
    setSelection(null)
    setEditor({ mode: 'new', ...orderedRange(from, to) })
    setEditorOpen(true)
  }

  /** One day picked (a click, the same day tapped twice, Enter twice):
   * its menu, to choose between a strip and a task. Several days are a
   * strip. `at`: where (the pointer), else under the day's number. */
  const pick = (from: string, to: string, at?: { x: number; y: number }) => {
    if (from !== to) {
      openNew(from, to)
      return
    }
    openDayMenu(from, at)
  }

  const openDayMenu = (day: string, at?: { x: number; y: number }) => {
    let point = at
    if (!point) {
      const rect = document
        .querySelector(`td[data-day="${day}"] [data-day-number]`)
        ?.getBoundingClientRect()
      point = rect ? { x: rect.left, y: rect.bottom } : { x: 0, y: 0 }
    }
    // The day stays highlighted while its menu is open.
    setSelection((s) => s ?? { anchor: day, focus: day, by: 'pointer' })
    setDayMenu({ day, ...point })
  }

  /** A new task due that day, in Tasks' own form, here. */
  const newTask = (day: string) => {
    setSelection(null)
    void queryClient.ensureQueryData(tasksTreeQueryOptions).then(() => {
      setTaskEditor({
        kind: 'task',
        mode: 'edit',
        folderId: null,
        date: parseDay(day),
      })
      setTaskOpen(true)
    })
  }

  /** A task's strip opens the task's details here (Tasks' dialog). */
  const openStrip = (strip: Strip) => {
    const { profile } = strip
    if (profile) {
      // Another profile's strip: its dialog here, saving there.
      if (strip.kind === 'event') {
        const event = others
          .find((o) => o.id === profile.id)
          ?.events.find((e) => e.id === strip.id)
        if (!event) return
        setEditor({ mode: 'edit', event, profile })
        setEditorOpen(true)
        return
      }
      // Its task: in Tasks, in that profile (switched to first).
      void openInProfile({
        profile: profile.id,
        to: '/tasks',
        target: { app: 'tasks', kind: 'item', id: strip.id },
      })
      return
    }
    if (strip.kind === 'block') {
      const block = data.blocks.find((b) => b.id === strip.id)
      if (block) editBlock(block)
      return
    }
    if (strip.kind !== 'task') return
    openTask(strip.id)
  }

  /** This profile's task, in Tasks' details dialog, here. */
  const openTask = (id: number) => {
    void queryClient.ensureQueryData(tasksTreeQueryOptions).then(() => {
      setTaskEditor({ kind: 'task', mode: 'view', taskId: id })
      setTaskOpen(true)
    })
  }

  // From Tasks' "Show in Calendar": that day's month, the task's strip (or
  // the day) focused, once the grid is there.
  const search = Route.useSearch()
  const navigateHere = useNavigate({ from: '/calendar' })
  useEffect(() => {
    if (!hydrated || !search.day) return
    const { day, task } = search
    setMonth(startOfMonth(parseDay(day)))
    requestAnimationFrame(() => {
      const strip = task
        ? document.querySelector<HTMLElement>(`[data-strip-key="task-${task}"]`)
        : null
      if (strip) strip.focus()
      else focusDayButton(day)
    })
    void navigateHere({
      search: { day: undefined, task: undefined },
      replace: true,
    })
  }, [hydrated, search.day, search.task])

  /** `n` / `N`: focus the next / previous strip or task, in date order
   * (from the focused one, else the focused day or today), wrapping and
   * flipping to its month. Enter then opens it (a task) or selects it. */
  const stepStrip = (step: 1 | -1) => {
    const ordered = [...strips].sort(byStart)
    if (!ordered.length) return
    const current = document.activeElement
      ?.closest<HTMLElement>('[data-strip-key]')
      ?.getAttribute('data-strip-key')
    let index = current ? ordered.findIndex((s) => s.key === current) : -1
    if (index !== -1) index += step
    else {
      const from = focusedDay() ?? isoDay(new Date())
      if (step === 1) index = ordered.findIndex((s) => s.start >= from)
      else {
        for (let i = ordered.length - 1; i >= 0; i--) {
          if (ordered[i].start < from) {
            index = i
            break
          }
        }
      }
      if (index === -1) index = step === 1 ? 0 : ordered.length - 1
    }
    const strip = ordered[(index + ordered.length) % ordered.length]
    stripEdit.select(null)
    setMonth(startOfMonth(parseDay(strip.start)))
    // After the month has rendered; its first piece (the week it starts).
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-strip-key="${strip.key}"]`)
        ?.focus(),
    )
  }
  const askDelete = (event: CalendarEvent) => {
    setToDelete(event)
    setDeleteOpen(true)
  }

  // The mouse wheel over the grid flips months: down = next, up =
  // previous. If the grid itself scrolls (a short window), it scrolls
  // first and flips once at its end. A trackpad sends a burst of small
  // deltas: they add up to one flip, then a short pause before the next.
  const gridRef = useRef<HTMLDivElement>(null)
  // The month inside the grid (what slides; see below).
  const slideRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    let total = 0
    let lastFlip = 0
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return // zoom
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      const down = e.deltaY > 0
      // The month's own height: a slide's transform would add to the
      // grid's scrollHeight for a moment.
      const height = slideRef.current?.scrollHeight ?? grid.scrollHeight
      const canScroll = down
        ? grid.scrollTop + grid.clientHeight < height - 1
        : grid.scrollTop > 0
      if (canScroll) return
      e.preventDefault()
      const now = Date.now()
      if (now - lastFlip < WHEEL_PAUSE_MS) return
      // Lines / pages (Firefox) count as a full step.
      const delta =
        e.deltaMode === 0 ? e.deltaY : Math.sign(e.deltaY) * WHEEL_STEP
      // A turn the other way starts over (no leftover from the last one).
      if (Math.sign(delta) !== Math.sign(total)) total = 0
      total += delta
      if (Math.abs(total) < WHEEL_STEP) return
      // Taken now: React may run the updater later, after `total` is reset.
      const step = total > 0 ? 1 : -1
      setMonth((m) => addMonths(m, step))
      total = 0
      lastFlip = now
    }
    grid.addEventListener('wheel', onWheel, { passive: false })
    return () => grid.removeEventListener('wheel', onWheel)
  }, [])

  // A finger does the same: swiping up = next month, down = previous
  // (once the grid, if it scrolls, is at that end when the swipe starts).
  // The month follows the finger a little, then slides on or springs back.
  // Sideways swipes are left to the app switcher (swipe-apps.tsx).
  // Animates the month; a grid that fits isn't let scroll meanwhile (the
  // moved month would flash a scrollbar).
  const slide = (frames: Array<Keyframe>, easing: string) => {
    const grid = gridRef.current
    const el = slideRef.current
    if (!grid || !el) return
    const fits = grid.scrollHeight <= grid.clientHeight
    if (fits) grid.style.overflow = 'hidden'
    const done = () => {
      if (fits) grid.style.overflow = ''
    }
    const animation = el.animate(frames, { duration: SLIDE_MS, easing })
    animation.onfinish = done
    animation.oncancel = done
  }
  const slideFn = useRef(slide)
  slideFn.current = slide
  const stripBusy = stripEdit.busy
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    let from: {
      x: number
      y: number
      atTop: boolean
      atBottom: boolean
      mode: 'flip' | 'none' | null
      dy: number
    } | null = null
    const setOffset = (dy: number) => {
      const el = slideRef.current
      if (el) el.style.transform = dy ? `translateY(${dy}px)` : ''
    }
    const springBack = (dy: number) => {
      setOffset(0)
      slideFn.current(
        [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        'ease-out',
      )
    }
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (from?.mode === 'flip') springBack(from.dy)
        from = null
        return
      }
      const touch = e.touches[0]
      from = {
        x: touch.clientX,
        y: touch.clientY,
        atTop: grid.scrollTop <= 0,
        atBottom: grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 1,
        mode: null,
        dy: 0,
      }
    }
    const onMove = (e: TouchEvent) => {
      if (!from || from.mode === 'none') return
      // A strip (or its handle) is being dragged: not a month swipe.
      if (stripBusy.current) {
        if (from.mode === 'flip') springBack(from.dy)
        from = null
        return
      }
      const touch = e.touches[0]
      const dx = touch.clientX - from.x
      const dy = touch.clientY - from.y
      if (from.mode === null) {
        if (Math.hypot(dx, dy) < 10) return
        const vertical = Math.abs(dy) > Math.abs(dx)
        const atEnd = dy < 0 ? from.atBottom : from.atTop
        from.mode = vertical && atEnd && e.cancelable ? 'flip' : 'none'
        if (from.mode === 'none') return
      }
      // Not a scroll (nor a pull-to-refresh): the month follows instead.
      e.preventDefault()
      from.dy = Math.max(-MAX_PULL, Math.min(MAX_PULL, dy * PULL))
      setOffset(from.dy)
    }
    const onEnd = () => {
      const swipe = from
      from = null
      if (swipe?.mode !== 'flip') return
      if (Math.abs(swipe.dy) >= FLIP_PULL) {
        // The month's own slide-in takes it from here.
        setOffset(0)
        setMonth((m) => addMonths(m, swipe.dy < 0 ? 1 : -1))
      } else {
        springBack(swipe.dy)
      }
    }
    const onCancel = () => {
      if (from?.mode === 'flip') springBack(from.dy)
      from = null
    }
    grid.addEventListener('touchstart', onStart, { passive: true })
    grid.addEventListener('touchmove', onMove, { passive: false })
    grid.addEventListener('touchend', onEnd)
    grid.addEventListener('touchcancel', onCancel)
    return () => {
      grid.removeEventListener('touchstart', onStart)
      grid.removeEventListener('touchmove', onMove)
      grid.removeEventListener('touchend', onEnd)
      grid.removeEventListener('touchcancel', onCancel)
    }
  }, [])

  // Every month change (buttons, keys, wheel, swipe) slides the new month
  // in from the side it came from: a later month from below, an earlier
  // one from above. Not with reduced motion.
  const shownMonth = useRef(month)
  useLayoutEffect(() => {
    const before = shownMonth.current
    shownMonth.current = month
    if (before.getTime() === month.getTime()) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const sign = month > before ? 1 : -1
    slide(
      [
        { transform: `translateY(${sign * SLIDE_FROM}px)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      'cubic-bezier(0.2, 0.8, 0.2, 1)',
    )
  }, [month])

  const goToDay = (day: string) => {
    setMonth(startOfMonth(parseDay(day)))
    // After the month has rendered.
    requestAnimationFrame(() => focusDayButton(day))
  }

  // Dragging over days: the pointer is followed over the grid, and letting
  // go adds a strip over the days covered (a click = one day). A finger
  // taps the first day, then the last (the same one again for one day): a
  // swipe switches app / month instead.
  const dragging = useRef(false)
  const tapped = useRef<{
    day: string
    target: EventTarget
    x: number
    y: number
  } | null>(null)
  // A finger held on a day (DAY_HOLD_MS, without moving) opens its menu.
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPointer = useRef('')
  const stopHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current)
    holdTimer.current = null
  }
  useEffect(() => stopHold, [])
  useEffect(() => {
    const dayAt = (e: PointerEvent) =>
      document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('td[data-day]')
        ?.getAttribute('data-day') ?? null
    const onMove = (e: PointerEvent) => {
      const tap = tapped.current
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) >= 10) {
        stopHold() // A swipe, not a hold.
      }
      if (!dragging.current) return
      const day = dayAt(e)
      if (day) setSelection((s) => (s ? { ...s, focus: day } : s))
    }
    const onUp = (e: PointerEvent) => {
      stopHold()
      const tap = tapped.current
      tapped.current = null
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) {
        const s = selectionRef.current
        if (s?.by === 'touch') {
          dropTouchClick(tap.target)
          pick(s.anchor, tap.day, { x: e.clientX, y: e.clientY })
        } else setSelection({ anchor: tap.day, focus: tap.day, by: 'touch' })
        return
      }
      if (!dragging.current) return
      dragging.current = false
      const s = selectionRef.current
      if (s) pick(s.anchor, s.focus, { x: e.clientX, y: e.clientY })
    }
    const onCancel = () => {
      stopHold()
      tapped.current = null
      if (!dragging.current) return
      dragging.current = false
      setSelection(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  })

  const onDayPointerDown = (day: string, e: React.PointerEvent) => {
    lastPointer.current = e.pointerType
    if (e.button !== 0) return
    // With a strip selected, a press elsewhere only lets go of it.
    if (stripEdit.selectedId !== null) {
      stripEdit.select(null)
      return
    }
    if (e.pointerType === 'touch') {
      const { clientX: x, clientY: y, target } = e
      tapped.current = { day, target, x, y }
      stopHold()
      holdTimer.current = setTimeout(() => {
        holdTimer.current = null
        if (tapped.current?.day !== day) return
        // A hold, not a tap: the coming pointerup does nothing.
        tapped.current = null
        setSelection(null)
        if ('vibrate' in navigator) navigator.vibrate(15) // Not on iOS.
        dropTouchClick(target)
        openDayMenu(day, { x, y })
      }, DAY_HOLD_MS)
      return
    }
    dragging.current = true
    setSelection({ anchor: day, focus: day, by: 'pointer' })
  }

  /** Right click on a day. A finger's long press is timed above (and the
   * browser's own menu for it kept from opening); the keyboard's menu key
   * opens it under the day's number. */
  const onDayContextMenu = (day: string, e: React.MouseEvent) => {
    if (e.defaultPrevented) return // A strip's own menu took it.
    e.preventDefault()
    if (lastPointer.current === 'touch') return // Timed above.
    if (dragging.current) {
      dragging.current = false
      setSelection(null)
    }
    stripEdit.select(null)
    const fromKeyboard = e.clientX === 0 && e.clientY === 0
    openDayMenu(day, fromKeyboard ? undefined : { x: e.clientX, y: e.clientY })
  }

  // Keys (not while typing or with a dialog open; listed in
  // calendar/shortcuts-dialog.tsx). DayPicker moves between days with the
  // arrows / PageUp / PageDown / Home / End; h/j/k/l, m/M and b/e are
  // sent as those.
  useEffect(() => {
    if (dialogOpen) return
    const onFocusIn = () => {
      const day = focusedDay()
      if (day) {
        setSelection((s) => (s?.by === 'key' ? { ...s, focus: day } : s))
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target)) return
      if (isShortcut(e, 'global.globalSearch')) {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      if (isShortcut(e, 'global.help')) {
        e.preventDefault()
        setHelpOpen(true)
        return
      }
      // The keys can be changed: `key` is the shortcut's default key.
      const key = shortcutKey(e, ['calendar'])
      if (key === null) return
      if (key === 'v') {
        e.preventDefault()
        toggleView()
        return
      }
      // The day planner: h / l a day, j / k scroll an hour, t today, a a
      // new time block; the rest (i, P…) as in the month.
      if (view === 'day') {
        // The selected block: Enter edits it, d / Delete deletes it, Esc
        // lets go of it.
        const selected = data.blocks.find((b) => b.id === selectedBlock)
        if (selected && ['Escape', 'Enter', 'd', 'Delete'].includes(key)) {
          e.preventDefault()
          if (key === 'Enter') editBlock(selected)
          else if (key === 'Escape') setSelectedBlock(null)
          else askDeleteBlock(selected)
          return
        }
        const scroll = (hours: number) =>
          plannerRef.current?.scrollBy({
            top: hours * hourHeight(plannerMinutes),
            behavior: 'smooth',
          })
        const handled: Record<string, (() => void) | undefined> = {
          h: () => plannerStep(-1),
          ArrowLeft: () => plannerStep(-1),
          l: () => plannerStep(1),
          ArrowRight: () => plannerStep(1),
          j: () => scroll(1),
          ArrowDown: () => scroll(1),
          k: () => scroll(-1),
          ArrowUp: () => scroll(-1),
          t: () => useUi.getState().setCalendarDay(null),
          a: newBlockByKey,
        }
        const run = handled[key]
        if (run) {
          e.preventDefault()
          run()
          return
        }
        if (key in DAY_KEY_ALIASES || key === 'Enter' || key === ' ') return
      }
      // The selected strip: Enter edits it, d / Delete deletes it, Esc lets
      // go of it.
      if (selectedEvent) {
        if (key === 'Escape') {
          e.preventDefault()
          stripEdit.select(null)
          return
        }
        if (key === 'Enter') {
          e.preventDefault()
          editEvent(selectedEvent)
          return
        }
        if (key === 'd' || key === 'Delete') {
          e.preventDefault()
          askDelete(selectedEvent)
          return
        }
      }
      // A focused strip takes Enter / Space itself (it gets selected).
      const onStrip = !!document.activeElement?.closest('[data-strip]')
      const day = onStrip ? null : focusedDay()
      const today = isoDay(new Date())
      if (key in DAY_KEY_ALIASES) {
        e.preventDefault()
        if (day) {
          sendDayKey(document.activeElement, key)
        } else if (key === 'm' || key === 'M') {
          setMonth((m) => addMonths(m, key === 'm' ? 1 : -1))
        } else {
          goToDay(today)
        }
        return
      }
      switch (key) {
        case 'Enter':
        case ' ': {
          if (!day) return
          e.preventDefault()
          const s = selectionRef.current
          if (s?.by === 'key') pick(s.anchor, day)
          else setSelection({ anchor: day, focus: day, by: 'key' })
          break
        }
        case 'Escape':
          if (selectionRef.current) {
            e.preventDefault()
            setSelection(null)
          }
          break
        case 'a': {
          e.preventDefault()
          const s = selectionRef.current
          if (s) openNew(s.anchor, s.focus)
          else openNew(day ?? today, day ?? today)
          break
        }
        case 't':
          e.preventDefault()
          goToDay(today)
          break
        case 'o':
          // That day's tasks, in Tasks.
          e.preventDefault()
          void navigate({ to: '/tasks', search: { day: day ?? today } })
          break
        case 'i':
          e.preventDefault()
          setListOpen(true)
          break
        case 'P':
          if (!hasOthers) return
          e.preventDefault()
          toggleScope()
          break
        case 'n':
        case 'N':
          e.preventDefault()
          stepStrip(key === 'n' ? 1 : -1)
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('focusin', onFocusIn)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('focusin', onFocusIn)
    }
  })

  // Month / day planner, next to ‹ Today › (in the dock on phones).
  const viewToggle = (
    <Hint
      label={`${view === 'day' ? 'Back to the month' : 'Day planner'} (${keyLabel('calendar.view')})`}
    >
      <Button
        variant={view === 'day' ? 'secondary' : 'outline'}
        size="icon"
        aria-label="Day planner"
        aria-pressed={view === 'day'}
        className="max-lg:size-10"
        onClick={toggleView}
      >
        <CalendarClockIcon />
      </Button>
    </Hint>
  )

  const shown = selection
    ? orderedRange(selection.anchor, selection.focus)
    : null

  return (
    <main data-fit className="flex h-dvh w-full flex-col gap-4 px-4 pt-8 pb-4">
      <AppHeader
        extra={
          <>
            {hasOthers && (
              <Hint
                label={`${showOthers ? 'Showing every profile' : 'Showing this profile only'} (${keyLabel('calendar.profiles')})`}
              >
                <Button
                  variant={showOthers ? 'secondary' : 'outline'}
                  size="icon"
                  aria-label="Show every profile's calendar"
                  aria-pressed={showOthers}
                  onClick={toggleScope}
                >
                  <LayersIcon />
                </Button>
              </Hint>
            )}
          </>
        }
        menu={
          <CalendarMenu
            settingsOpen={settingsOpen}
            onSettingsOpenChange={setSettingsOpen}
          />
        }
        onSearch={() => setSearchOpen(true)}
        onHelp={() => setHelpOpen(true)}
        title={false}
      >
        {view === 'day' ? (
          <MonthSwitcher
            after={viewToggle}
            unit="day"
            label={hydrated ? format(parseDay(plannerDay), 'EEEE d MMMM') : ''}
            shortLabel={
              hydrated ? format(parseDay(plannerDay), 'EEE d MMM') : ''
            }
            onPrev={() => plannerStep(-1)}
            onNext={() => plannerStep(1)}
            onToday={() => useUi.getState().setCalendarDay(null)}
            todayLabel="Today"
            keys={{
              prev: 'calendar.left',
              next: 'calendar.right',
              today: 'calendar.today',
            }}
          />
        ) : (
          <MonthSwitcher
            after={viewToggle}
            label={hydrated ? format(month, 'MMMM yyyy') : ''}
            shortLabel={hydrated ? format(month, 'MMM yyyy') : ''}
            onPrev={() => setMonth((m) => addMonths(m, -1))}
            onNext={() => setMonth((m) => addMonths(m, 1))}
            onToday={() => goToDay(isoDay(new Date()))}
            todayLabel="Today"
            keys={{
              prev: 'calendar.prevMonth',
              next: 'calendar.nextMonth',
              today: 'calendar.today',
            }}
          />
        )}
      </AppHeader>

      {view === 'day' && hydrated && (
        <DayPlanner
          day={plannerDay}
          step={plannerMinutes}
          onStepChange={(next) => useUi.getState().setCalendarStep(next)}
          blocks={dayBlocks}
          tasks={data.tasks}
          events={data.events}
          scrollRef={plannerRef}
          onNewBlock={newBlock}
          onOpenBlock={editBlock}
          onChangeBlock={(block, startMinute, endMinute) =>
            patchBlock(block, { startMinute, endMinute })
          }
          onBlockMenu={(block, x, y) => setBlockMenu({ block, x, y })}
          selectedId={selectedBlock}
          onSelect={setSelectedBlock}
          onOpenTask={openTask}
          onCompleteTask={(id) => completeTask(id)}
          onOpenEvent={editEvent}
        />
      )}
      {/* The month stays mounted under the planner (its listeners keep
          their element). */}
      <div
        className={cn(
          'relative flex min-h-0 flex-1 flex-col',
          view === 'day' && 'hidden',
        )}
      >
        {/* Touch: the first day is tapped; the next tap makes the strip. */}
        {selection?.by === 'touch' && (
          <div className="pointer-events-none absolute inset-x-0 top-8 z-20 flex justify-center">
            <Badge
              variant="secondary"
              className="pointer-events-auto h-auto gap-2 py-1 pr-1 pl-3 shadow-md"
            >
              From {format(parseDay(selection.anchor), 'EEE d MMM')}: tap the
              last day
              <Button
                size="xs"
                variant="outline"
                onClick={() => setSelection(null)}
              >
                Cancel
              </Button>
            </Badge>
          </div>
        )}
        <div ref={gridRef} className="min-h-0 flex-1 overflow-auto">
          <div ref={slideRef} className="size-full">
            {hydrated && (
              <MonthGrid
                month={month}
                onMonthChange={setMonth}
                strips={strips}
                selection={shown}
                onDayPointerDown={onDayPointerDown}
                onDayContextMenu={onDayContextMenu}
                onOpenStrip={openStrip}
                onBlockMenu={(id, x, y) => {
                  const block = data.blocks.find((b) => b.id === id)
                  if (block) setBlockMenu({ block, x, y })
                }}
                events={eventsById}
                tasks={tasksById}
                onCompleteTask={(task) => completeTask(task.id)}
                edit={stripEdit}
              />
            )}
          </div>
        </div>
      </div>
      <DayMenu
        at={dayMenu}
        onClose={() => {
          setDayMenu(null)
          setSelection(null)
        }}
        onNewStrip={(day) => openNew(day, day)}
        onNewTask={newTask}
        onShowTasks={(day) => void navigate({ to: '/tasks', search: { day } })}
        onPlanDay={openPlanner}
      />
      <BlockMenu
        at={blockMenu}
        block={blockMenu?.block ?? null}
        onClose={() => setBlockMenu(null)}
        onEdit={editBlock}
        onColor={(block, color) => patchBlock(block, { color })}
        onDelete={askDeleteBlock}
      />
      <DeleteBlockDialog
        block={blockToDelete}
        open={blockDeleteOpen}
        onOpenChange={(open) => {
          setBlockDeleteOpen(open)
          if (!open) setSelectedBlock(null)
        }}
      />
      <BlockDialog
        editor={blockEditor}
        open={blockOpen}
        onOpenChange={setBlockOpen}
        step={plannerMinutes}
      />
      <TaskStripMenu
        at={stripEdit.menu?.kind === 'task' ? stripEdit.menu : null}
        task={
          stripEdit.menu?.kind === 'task'
            ? (tasksById.get(stripEdit.menu.id) ?? null)
            : null
        }
        onClose={stripEdit.closeMenu}
        onOpen={(task) => openTask(task.id)}
        onComplete={(task) => completeTask(task.id)}
      />
      <StripMenu
        at={stripEdit.menu?.kind === 'event' ? stripEdit.menu : null}
        event={
          stripEdit.menu?.kind === 'event'
            ? (eventsById.get(stripEdit.menu.id) ?? null)
            : null
        }
        onClose={stripEdit.closeMenu}
        onEdit={editEvent}
        onColor={stripEdit.setColor}
        onDelete={askDelete}
      />

      <EventDialog
        editor={editor}
        open={editorOpen}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (open) return
          setSelection(null)
          if (backToList.current) {
            backToList.current = false
            setListOpen(true)
          }
        }}
      />
      <StripsDialog
        open={listOpen}
        onOpenChange={setListOpen}
        events={data.events}
        onGo={(event) => goToDay(event.startDay)}
        onEdit={(event) => {
          backToList.current = true
          editEvent(event)
        }}
        onDelete={(event) => {
          backToList.current = true
          askDelete(event)
        }}
      />
      <DeleteStripDialog
        event={toDelete}
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (open) return
          if (backToList.current) {
            backToList.current = false
            setListOpen(true)
          }
        }}
      />
      <CalendarTaskDialog
        state={taskEditor}
        open={taskOpen}
        onOpenChange={setTaskOpen}
        onChange={(state) => {
          setTaskEditor(state)
          setTaskOpen(true)
        }}
      />
      <AssistantBox enabled={!dialogOpen} phonesOnly />
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </main>
  )
}

/** How long a finger is held on a day to open its menu (ms). */
const DAY_HOLD_MS = 500

// Wheel → month: how much scrolling makes one flip (px), and the pause
// after one before the next.
const WHEEL_STEP = 40
const WHEEL_PAUSE_MS = 400

// Swipe → month: the month follows the finger at PULL × its distance, at
// most MAX_PULL px, and flips once pulled FLIP_PULL px. A new month slides
// in from SLIDE_FROM px away over SLIDE_MS.
const PULL = 0.4
const MAX_PULL = 120
const FLIP_PULL = 40
const SLIDE_FROM = 48
const SLIDE_MS = 220
