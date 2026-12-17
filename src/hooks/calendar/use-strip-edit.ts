import { useQueryClient } from '@tanstack/react-query'
import { addDays, differenceInCalendarDays } from 'date-fns'
import { useEffect, useRef, useState } from 'react'

import type { StripMenuAt } from '@/components/calendar/strip-menu'
import { toast } from '@/components/ui/toast'
import type { CalendarEvent } from '@/db/schema'
import type { CalendarColor } from '@/lib/calendar/colors'
import { isoDay, parseDay } from '@/lib/calendar/layout'
import { dropTouchClick } from '@/lib/touch-click'
import { calendarQueryOptions, updateEvent } from '@/server/calendar.functions'

// Moving and resizing the Calendar's strips with the pointer. A task's
// strip (open, this profile's) moves the same way, to another due day
// (`onMoveTask`; one day, no handles), and a click opens it instead of
// selecting it.
//
// Mouse / pen: press a strip and drag to move it; a click selects it (its
// ends then show handles: drag one to make it longer or shorter; a click on
// the selected strip edits it); right click opens its menu.
// Touch: hold a strip (HOLD_MS) to grab it, then drag to move it; let go
// without dragging and it's selected (handles, as above); keep holding
// (MENU_MS) and its menu opens instead. A finger that moves before the hold
// is a scroll / swipe, as ever.

/** Touch: holding this long grabs the strip. */
const HOLD_MS = 300
/** Touch: holding this long, without dragging, opens the menu. */
const MENU_MS = 900
/** How far (px) the pointer goes before it's a drag (or, before the hold on
 * touch, a scroll). */
const SLOP = 8

export type StripEdge = 'start' | 'end'

/** A task as the Calendar has it (its strip). */
export type StripTask = {
  id: number
  title: string
  dueAt: Date
  completedAt: Date | null
}

type Press = {
  kind: 'event' | 'task'
  id: number
  mode: 'move' | StripEdge
  touch: boolean
  /** Touch: held long enough to be grabbed. Mouse: at once. */
  active: boolean
  moved: boolean
  wasSelected: boolean
  x: number
  y: number
  /** The day pressed, and the strip's days then. */
  grabDay: string
  start: string
  end: string
}

/** The day cell at a point, even under a strip drawn over it. */
function dayAtPoint(x: number, y: number) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el instanceof HTMLElement && el.matches('td[data-day]')) {
      return el.dataset.day ?? null
    }
  }
  return null
}

/** A short buzz where the device can (not iOS). */
function buzz(ms: number) {
  if ('vibrate' in navigator) navigator.vibrate(ms)
}

export function useStripEdit({
  events,
  onEdit,
  tasks,
  onOpenTask,
  onMoveTask,
}: {
  events: Array<CalendarEvent>
  onEdit: (event: CalendarEvent) => void
  tasks: Array<StripTask>
  /** A task strip clicked / tapped. */
  onOpenTask: (task: StripTask) => void
  /** A task strip dropped on another day (`YYYY-MM-DD`). */
  onMoveTask: (task: StripTask, day: string) => void
}) {
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  /** Touch: the strip held long enough to be grabbed (drawn lifted), by
   * its strip key (`event-1`, `task-2`). */
  const [grabbedKey, setGrabbedKey] = useState<string | null>(null)
  /** The days a strip being dragged would get. */
  const [preview, setPreview] = useState<{
    key: string
    kind: 'event' | 'task'
    id: number
    start: string
    end: string
  } | null>(null)
  const [menu, setMenu] = useState<StripMenuAt | null>(null)

  const press = useRef<Press | null>(null)
  const previewRef = useRef(preview)
  previewRef.current = preview
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([])
  /** True while a finger holds a strip or a handle: the page mustn't scroll
   * or flip months under it (read by the grid's swipe handler). */
  const busy = useRef(false)
  const lastPointer = useRef('mouse')

  const latest = { events, onEdit, tasks, onOpenTask, onMoveTask }
  const latestRef = useRef(latest)
  latestRef.current = latest

  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  // A finger's touch events, listened to on the element it pressed: once
  // a dragged strip is drawn in another day's cell, the element pressed is
  // gone from the page, and its touch events (still sent to it) no longer
  // reach the window.
  const touchHandlers = useRef<{
    move: (e: TouchEvent) => void
    up: () => void
  } | null>(null)
  const detachTouch = useRef<(() => void) | null>(null)

  const end = () => {
    detachTouch.current?.()
    detachTouch.current = null
    clearTimers()
    press.current = null
    busy.current = false
    setGrabbedKey(null)
    setPreview(null)
  }

  /** Saves a strip's new days / colour: shown at once, put back on failure. */
  const save = (
    event: CalendarEvent,
    change: Partial<Pick<CalendarEvent, 'startDay' | 'endDay' | 'color'>>,
  ) => {
    const next = { ...event, ...change }
    queryClient.setQueryData(calendarQueryOptions.queryKey, (data) =>
      data
        ? {
            ...data,
            events: data.events.map((e) => (e.id === event.id ? next : e)),
          }
        : data,
    )
    updateEvent({
      data: {
        id: next.id,
        title: next.title,
        color: next.color as CalendarColor,
        startDay: next.startDay,
        endDay: next.endDay,
      },
    })
      .catch((error: unknown) =>
        toast.add({
          title: "Couldn't save",
          description: error instanceof Error ? error.message : String(error),
          type: 'error',
        }),
      )
      .finally(() => queryClient.invalidateQueries(calendarQueryOptions))
  }

  useEffect(() => {
    /** The pointer (or finger) at x, y. */
    const moveTo = (p: Press, x: number, y: number) => {
      const far = Math.hypot(x - p.x, y - p.y) > SLOP
      if (!p.active) {
        // A finger that moves before the hold: a scroll or a swipe.
        if (far) end()
        return
      }
      if (!p.moved) {
        if (!far) return
        p.moved = true
        clearTimers() // Dragging: no menu.
      }
      const day = dayAtPoint(x, y)
      if (!day) return
      let start = p.start
      let finish = p.end
      if (p.mode === 'move') {
        const by = differenceInCalendarDays(parseDay(day), parseDay(p.grabDay))
        start = isoDay(addDays(parseDay(p.start), by))
        finish = isoDay(addDays(parseDay(p.end), by))
      } else if (p.mode === 'start') {
        start = day < p.end ? day : p.end
      } else {
        finish = day > p.start ? day : p.start
      }
      const now = previewRef.current
      if (now?.start !== start || now.end !== finish) {
        setPreview({
          key: `${p.kind}-${p.id}`,
          kind: p.kind,
          id: p.id,
          start,
          end: finish,
        })
      }
    }
    /** Let go. */
    const finish = (p: Press) => {
      const to = previewRef.current
      end()
      if (p.kind === 'task') {
        const task = latestRef.current.tasks.find((t) => t.id === p.id)
        if (!task) return
        if (!p.moved) latestRef.current.onOpenTask(task)
        else if (to && to.start !== p.start) {
          latestRef.current.onMoveTask(task, to.start)
        }
        return
      }
      const event = latestRef.current.events.find((e) => e.id === p.id)
      if (!event) return
      if (p.moved) {
        if (to && (to.start !== event.startDay || to.end !== event.endDay)) {
          save(event, { startDay: to.start, endDay: to.end })
        }
        setSelectedId(p.id)
        return
      }
      if (p.mode !== 'move') return
      // A click / tap (or a hold let go): select it; on the selected one, edit.
      if (p.wasSelected && !p.touch) latestRef.current.onEdit(event)
      else setSelectedId(p.id)
    }
    // A mouse / pen goes by pointer events. A finger goes by touch events:
    // a held (long-pressed) touch can lose its pointer to the browser
    // (pointercancel) on Android, while its touch events keep coming, so a
    // grabbed strip would otherwise never move.
    const onMove = (e: PointerEvent) => {
      const p = press.current
      if (p && !p.touch) moveTo(p, e.clientX, e.clientY)
    }
    const onUp = () => {
      const p = press.current
      if (p && !p.touch) finish(p)
    }
    const onCancel = () => {
      // Once a finger has grabbed it, only its touch ends it.
      if (press.current?.touch && press.current.active) return
      end()
    }
    // A grabbed strip (or a handle) follows the finger: no scrolling.
    const onTouchMove = (e: TouchEvent) => {
      const p = press.current
      if (!p?.touch) return
      if (busy.current && e.cancelable) e.preventDefault()
      const t = e.touches[0]
      moveTo(p, t.clientX, t.clientY)
    }
    const onTouchEnd = () => {
      const p = press.current
      if (p?.touch) finish(p)
    }
    touchHandlers.current = { move: onTouchMove, up: onTouchEnd }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      end()
    }
  }, [])

  const begin = (
    target: { kind: 'event' | 'task'; id: number; start: string; end: string },
    mode: Press['mode'],
    e: React.PointerEvent,
  ) => {
    clearTimers()
    const touch = e.pointerType === 'touch'
    press.current = {
      kind: target.kind,
      id: target.id,
      mode,
      touch,
      // A handle drags at once (it's `touch-none`); a strip under a finger
      // only once held.
      active: !touch || mode !== 'move',
      moved: false,
      wasSelected: target.kind === 'event' && selectedId === target.id,
      x: e.clientX,
      y: e.clientY,
      grabDay: dayAtPoint(e.clientX, e.clientY) ?? target.start,
      start: target.start,
      end: target.end,
    }
    busy.current = press.current.active && touch
    // A finger: its touch events, on the element it pressed (see above).
    const handlers = touchHandlers.current
    if (touch && handlers) {
      const el = e.currentTarget as HTMLElement
      const cancel = () => end()
      el.addEventListener('touchmove', handlers.move, { passive: false })
      el.addEventListener('touchend', handlers.up)
      el.addEventListener('touchcancel', cancel)
      detachTouch.current = () => {
        el.removeEventListener('touchmove', handlers.move)
        el.removeEventListener('touchend', handlers.up)
        el.removeEventListener('touchcancel', cancel)
      }
    }
  }

  /** Touch: holding grabs the strip, holding longer (still) opens its
   * menu. */
  const holdTimers = (
    e: React.PointerEvent,
    kind: 'event' | 'task',
    id: number,
  ) => {
    if (e.pointerType !== 'touch') return
    const { clientX: x, clientY: y, target } = e
    timers.current = [
      setTimeout(() => {
        const p = press.current
        if (!p) return
        p.active = true
        busy.current = true
        setGrabbedKey(`${kind}-${id}`)
        buzz(10)
      }, HOLD_MS),
      setTimeout(() => {
        const p = press.current
        if (!p || p.moved) return
        end()
        if (kind === 'event') setSelectedId(id)
        dropTouchClick(target)
        setMenu({ kind, id, x, y })
        buzz(15)
      }, MENU_MS),
    ]
  }

  return {
    selectedId,
    grabbedKey,
    preview,
    menu,
    busy,
    select: setSelectedId,
    closeMenu: () => setMenu(null),
    setColor: (event: CalendarEvent, color: CalendarColor) =>
      save(event, { color }),

    onStripPointerDown(event: CalendarEvent, e: React.PointerEvent) {
      lastPointer.current = e.pointerType
      // A strip is grabbed, not the start of a new range on its day.
      e.stopPropagation()
      if (e.button !== 0) return
      begin(
        {
          kind: 'event',
          id: event.id,
          start: event.startDay,
          end: event.endDay,
        },
        'move',
        e,
      )
      holdTimers(e, 'event', event.id)
    },

    /** A task's strip: dragged to another day; a click opens it. */
    onTaskPointerDown(task: StripTask, day: string, e: React.PointerEvent) {
      lastPointer.current = e.pointerType
      e.stopPropagation()
      if (e.button !== 0) return
      begin({ kind: 'task', id: task.id, start: day, end: day }, 'move', e)
      holdTimers(e, 'task', task.id)
    },

    onHandlePointerDown(
      event: CalendarEvent,
      edge: StripEdge,
      e: React.PointerEvent,
    ) {
      lastPointer.current = e.pointerType
      e.stopPropagation()
      if (e.button !== 0) return
      e.preventDefault()
      begin(
        {
          kind: 'event',
          id: event.id,
          start: event.startDay,
          end: event.endDay,
        },
        edge,
        e,
      )
    },

    /** Right click. (A finger's long press is timed above; the browser's
     * own menu for it is only kept from opening.) */
    onStripContextMenu(
      kind: 'event' | 'task',
      id: number,
      e: React.MouseEvent,
    ) {
      e.preventDefault()
      e.stopPropagation()
      if (lastPointer.current === 'touch') return
      end()
      if (kind === 'event') setSelectedId(id)
      setMenu({ kind, id, x: e.clientX, y: e.clientY })
    },
  }
}

export type StripEdit = ReturnType<typeof useStripEdit>
