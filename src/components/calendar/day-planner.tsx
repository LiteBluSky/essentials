import { CheckIcon, CircleIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { CalendarBlock, CalendarEvent } from '@/db/schema'
import {
  DAY_MINUTES,
  STEPS,
  clock,
  layoutDay,
  snap,
} from '@/lib/calendar/blocks'
import { colorClass } from '@/lib/calendar/colors'
import { isoDay } from '@/lib/calendar/layout'
import { taskTone } from '@/lib/tasks/tree'
import { dropTouchClick } from '@/lib/touch-click'
import { cn } from '@/lib/utils'
import { HOLD_MS, HOLD_SLOP, setHoldDragging } from '@/hooks/use-hold-to-drag'

// The Calendar's day planner: one day as a column of times, like Outlook's
// day view. Time blocks (time set aside, `calendar_blocks`) and the tasks
// due that day sit at their times; strips over the day are listed above.
// Adding a block: a mouse drags over the times (a click: one step); a
// finger holds a time still `HOLD_MS`, then may drag to stretch it (a tap,
// a scroll or a sideways swipe adds nothing). A click / tap on a block
// selects it: handles at its top and bottom resize it, dragging it moves
// it, and another click / tap opens it. A mouse drags any block to move
// it; a finger holds one (`GRAB_MS`) to pick it up, then drags it. Right
// click / a longer hold (`MENU_MS`) opens its menu (Edit, Colour, Delete).

export type PlannerTask = {
  id: number
  title: string
  dueAt: Date
  completedAt: Date | null
}

const STEP_ITEMS = STEPS.map((s) => ({
  value: String(s),
  label: s === 60 ? '1 hour' : `${s} min`,
}))

/** One hour's height (px): every step at least 20 px high. */
export function hourHeight(step: number) {
  return Math.max(48, (60 / step) * 20)
}

const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes()

/** A short buzz where the device can (not iOS). */
function buzz(ms: number) {
  if ('vibrate' in navigator) navigator.vibrate(ms)
}

/** What a pointer is doing in the planner. */
type Gesture =
  // A finger on a time, waiting to be held still long enough.
  | {
      kind: 'hold'
      pointerId: number
      touch: true
      x: number
      y: number
      minute: number
      timer: ReturnType<typeof setTimeout>
    }
  | { kind: 'create'; pointerId: number; touch: boolean }
  | {
      kind: 'resize'
      pointerId: number
      touch: boolean
      block: CalendarBlock
      edge: 'start' | 'end'
    }
  | {
      kind: 'move'
      pointerId: number
      block: CalendarBlock
      x: number
      y: number
      /** Grabbed: a mouse at once; a finger once held (or on a selected
       * block). Before that, a finger that moves is scrolling. */
      active: boolean
      moved: boolean
      touch: boolean
      wasSelected: boolean
      timers: Array<ReturnType<typeof setTimeout>>
    }

/** Touch: holding a block this long grabs it; this long without moving
 * opens its menu (as strips). */
const GRAB_MS = 300
const MENU_MS = 900

/** A block being resized / moved, where it would land. */
type Preview = { id: number; start: number; end: number }

export function DayPlanner({
  day,
  step,
  onStepChange,
  blocks,
  tasks,
  events,
  scrollRef,
  onNewBlock,
  onOpenBlock,
  onChangeBlock,
  selectedId,
  onSelect,
  onBlockMenu,
  onOpenTask,
  onCompleteTask,
  onOpenEvent,
}: {
  day: string
  step: number
  onStepChange: (step: number) => void
  /** This day's. */
  blocks: Array<CalendarBlock>
  /** Every dated task (this day's are picked here). */
  tasks: Array<PlannerTask>
  /** Every strip (those over this day are listed). */
  events: Array<CalendarEvent>
  scrollRef: RefObject<HTMLDivElement | null>
  onNewBlock: (start: number, end: number) => void
  onOpenBlock: (block: CalendarBlock) => void
  /** Resized or moved: its new times. */
  onChangeBlock: (block: CalendarBlock, start: number, end: number) => void
  /** The block showing its handles. */
  selectedId: number | null
  onSelect: (id: number | null) => void
  /** Its menu (right click / a long hold), at a point. */
  onBlockMenu: (block: CalendarBlock, x: number, y: number) => void
  onOpenTask: (id: number) => void
  onCompleteTask: (id: number) => void
  onOpenEvent: (event: CalendarEvent) => void
}) {
  const hour = hourHeight(step)
  const perMinute = hour / 60
  const laneRef = useRef<HTMLDivElement>(null)

  // The time now, for the red line (today only), moved each minute.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const isToday = day === isoDay(now)

  // Opened on a day: scrolled to an hour before now (today), else 8:00.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const at = isToday ? minutesOf(new Date()) - 60 : 8 * 60
    el.scrollTop = Math.max(0, at * perMinute)
    // Only when the day or the scale changes (not as the clock ticks).
  }, [day, perMinute])

  const dayTasks = useMemo(
    () => tasks.filter((t) => isoDay(t.dueAt) === day),
    [tasks, day],
  )
  const dayEvents = useMemo(
    () => events.filter((e) => e.startDay <= day && e.endDay >= day),
    [events, day],
  )

  const [preview, setPreview] = useState<Preview | null>(null)
  const items = useMemo(
    () =>
      layoutDay([
        ...blocks.map((block) => {
          const p = preview?.id === block.id ? preview : null
          return {
            key: `block-${block.id}`,
            start: p ? p.start : block.startMinute,
            end: p ? p.end : block.endMinute,
            block,
            task: null,
          }
        }),
        // A task takes one step at its due time.
        ...dayTasks.map((task) => {
          const start = minutesOf(task.dueAt)
          return {
            key: `task-${task.id}`,
            start,
            end: Math.min(DAY_MINUTES, start + step),
            block: null,
            task,
          }
        }),
      ]),
    [blocks, dayTasks, step, preview],
  )

  // Dragging over the times: from / to (minutes, snapped to the step).
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const rawMinute = (clientY: number) => {
    const top = laneRef.current?.getBoundingClientRect().top ?? 0
    return (clientY - top) / perMinute
  }
  const minuteAt = (clientY: number) =>
    Math.min(DAY_MINUTES - step, snap(rawMinute(clientY), step))
  const rangeOf = (d: { from: number; to: number }) => ({
    start: Math.min(d.from, d.to),
    end: Math.max(d.from, d.to) + step,
  })
  const range = drag && rangeOf(drag)

  // The pointer's gesture, and the latest values for the window listeners.
  const gesture = useRef<Gesture | null>(null)
  // A drag that just ended: the click that follows it isn't a tap.
  const suppressClick = useRef(false)
  // The last press's pointer (a finger's long press opens the menu itself).
  const lastPointer = useRef('mouse')
  const latest = useRef({
    onSelect,
    onBlockMenu,
    drag,
    preview,
    step,
    perMinute,
    onNewBlock,
    onChangeBlock,
  })
  latest.current = {
    onSelect,
    onBlockMenu,
    drag,
    preview,
    step,
    perMinute,
    onNewBlock,
    onChangeBlock,
  }
  const minuteAtRef = useRef(minuteAt)
  minuteAtRef.current = minuteAt
  const rawMinuteRef = useRef(rawMinute)
  rawMinuteRef.current = rawMinute

  // While a finger drags (a held time, a handle, a selected block) the
  // page doesn't scroll and the app swipe waits.
  const busy = useRef(false)
  const setBusy = (on: boolean) => {
    busy.current = on
    if (on) setHoldDragging(true)
    // After this touch's own touchend (the app swipe checks it there).
    else setTimeout(() => setHoldDragging(false), 0)
  }

  useEffect(() => {
    const end = () => {
      const g = gesture.current
      if (g?.kind === 'hold') clearTimeout(g.timer)
      if (g?.kind === 'move') g.timers.forEach(clearTimeout)
      gesture.current = null
      if (busy.current) setBusy(false)
      setDrag(null)
      setPreview(null)
    }
    /** The pointer (or finger) at x, y. */
    const moveTo = (g: Gesture, x: number, y: number) => {
      const { step: s, perMinute: pm } = latest.current
      switch (g.kind) {
        case 'hold':
          // Moved first: a scroll or a swipe, not a hold.
          if (Math.hypot(x - g.x, y - g.y) > HOLD_SLOP) end()
          return
        case 'create': {
          const at = minuteAtRef.current(y)
          setDrag((d) => (d && d.to !== at ? { ...d, to: at } : d))
          return
        }
        case 'resize': {
          const m = snap(rawMinuteRef.current(y) + s / 2, s)
          const { startMinute: a, endMinute: b } = g.block
          setPreview(
            g.edge === 'start'
              ? {
                  id: g.block.id,
                  start: Math.max(0, Math.min(m, b - s)),
                  end: b,
                }
              : {
                  id: g.block.id,
                  start: a,
                  end: Math.min(DAY_MINUTES, Math.max(m, a + s)),
                },
          )
          return
        }
        case 'move': {
          const dy = y - g.y
          const far = Math.hypot(x - g.x, dy) > HOLD_SLOP
          // A finger moving before the hold: a scroll / swipe.
          if (!g.active) {
            if (far) end()
            return
          }
          if (!g.moved && !far) return
          g.moved = true
          g.timers.forEach(clearTimeout)
          const { startMinute: a, endMinute: b } = g.block
          const delta = Math.round(dy / pm / s) * s
          const start = Math.max(0, Math.min(a + delta, DAY_MINUTES - (b - a)))
          setPreview({ id: g.block.id, start, end: start + (b - a) })
          return
        }
      }
    }
    /** Let go. */
    const finish = (g: Gesture) => {
      const {
        drag: d,
        preview: p,
        onNewBlock: add,
        onChangeBlock: change,
      } = latest.current
      if (g.kind === 'create' && d) {
        const r = rangeOf(d)
        add(r.start, r.end)
      } else if (
        g.kind === 'move' &&
        g.touch &&
        g.active &&
        !g.moved &&
        !g.wasSelected
      ) {
        // Held and let go without dragging: selected (handles), like a tap.
        suppressClick.current = true
        latest.current.onSelect(g.block.id)
      } else if (g.kind === 'resize' || (g.kind === 'move' && g.moved)) {
        suppressClick.current = true
        const { block } = g
        if (p && (p.start !== block.startMinute || p.end !== block.endMinute)) {
          change(block, p.start, p.end)
        }
      }
      end()
    }
    // A mouse / pen goes by pointer events. A finger goes by touch events:
    // a held (long-pressed) touch can lose its pointer to the browser
    // (pointercancel) on Android, while its touch events keep coming.
    const onMove = (e: PointerEvent) => {
      const g = gesture.current
      if (!g || e.pointerId !== g.pointerId || g.touch) return
      moveTo(g, e.clientX, e.clientY)
    }
    const onUp = (e: PointerEvent) => {
      const g = gesture.current
      if (!g || e.pointerId !== g.pointerId || g.touch) return
      finish(g)
    }
    const onCancel = () => {
      // Once a finger has something, only its touch ends it.
      if (gesture.current?.touch && busy.current) return
      end()
    }
    const onTouchMove = (e: TouchEvent) => {
      const g = gesture.current
      if (!g?.touch) return
      // Dragging: the page doesn't scroll under it.
      if (busy.current && e.cancelable) e.preventDefault()
      const t = e.touches[0]
      moveTo(g, t.clientX, t.clientY)
    }
    const onTouchEnd = () => {
      const g = gesture.current
      if (g?.touch) finish(g)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd)
    window.addEventListener('touchcancel', end)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', end)
    }
    // Reads everything through refs.
  }, [])

  const hours = Array.from({ length: 24 }, (_, h) => h)
  const slots = Array.from({ length: DAY_MINUTES / step }, (_, i) => i * step)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        {/* What's on over the whole day (strips). */}
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {dayEvents.map((event) => (
            <button
              key={event.id}
              type="button"
              onClick={() => onOpenEvent(event)}
              className={cn(
                'h-6 max-w-60 truncate rounded-sm px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring',
                colorClass(event.color),
              )}
            >
              {event.title || 'Untitled'}
            </button>
          ))}
        </div>
        <Select
          items={STEP_ITEMS}
          value={String(step)}
          onValueChange={(value) => onStepChange(Number(value))}
        >
          <SelectTrigger aria-label="Step" className="w-28 shrink-0 max-lg:h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {STEP_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div
        ref={scrollRef}
        data-day-planner
        className="min-h-0 flex-1 overflow-y-auto rounded-lg border"
      >
        <div className="relative flex" style={{ height: 24 * hour }}>
          {/* The hours. */}
          <div className="relative w-14 shrink-0 border-r">
            {hours.map((h) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums first:translate-y-0.5"
                style={{ top: h * hour }}
              >
                {clock(h * 60)}
              </span>
            ))}
          </div>

          {/* The day: steps to drag over, then what's in it. */}
          <div
            ref={laneRef}
            className="relative flex-1 cursor-cell touch-pan-y select-none [-webkit-touch-callout:none]"
            // No long-press menu (a held time adds a block).
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              // With a block selected, a press elsewhere only lets go of it.
              if (selectedId !== null) {
                onSelect(null)
                return
              }
              const at = minuteAt(e.clientY)
              const { pointerId } = e
              if (e.pointerType !== 'touch') {
                // A mouse drags over the times straight away.
                gesture.current = { kind: 'create', pointerId, touch: false }
                setDrag({ from: at, to: at })
                return
              }
              // A finger: held still, it starts a block there.
              gesture.current = {
                kind: 'hold',
                pointerId,
                touch: true,
                x: e.clientX,
                y: e.clientY,
                minute: at,
                timer: setTimeout(() => {
                  if (gesture.current?.kind !== 'hold') return
                  gesture.current = { kind: 'create', pointerId, touch: true }
                  setBusy(true)
                  setDrag({ from: at, to: at })
                  buzz(15)
                }, HOLD_MS),
              }
            }}
          >
            {slots.map((m) => (
              <div
                key={m}
                aria-hidden
                className={cn(
                  'absolute inset-x-0 border-t',
                  m % 60 === 0
                    ? 'border-border'
                    : 'border-border/40 border-dashed',
                )}
                style={{ top: m * perMinute }}
              />
            ))}

            {range && (
              <div
                aria-hidden
                className="absolute inset-x-1 z-10 rounded-md bg-primary/15 px-2 py-0.5 text-xs text-foreground ring-1 ring-primary/40"
                style={{
                  top: range.start * perMinute,
                  height: (range.end - range.start) * perMinute,
                }}
              >
                {clock(range.start)}–{clock(range.end)}
              </div>
            )}

            {items.map((item) => {
              const style = {
                top: item.start * perMinute + 1,
                height: Math.max((item.end - item.start) * perMinute - 2, 18),
                left: `calc(${(item.column / item.columns) * 100}% + 4px)`,
                width: `calc(${100 / item.columns}% - 8px)`,
              }
              if (item.block) {
                const { block } = item
                const tall = (item.end - item.start) * perMinute >= 36
                const selected = selectedId === block.id
                const editing = preview?.id === block.id
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-planner-item
                    aria-pressed={selected}
                    // Selected: a finger drags it (or its handles), so it
                    // neither scrolls nor swipes to another app.
                    data-no-swipe={selected ? '' : undefined}
                    style={style}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      lastPointer.current = e.pointerType
                      if (e.button !== 0) return
                      const touch = e.pointerType === 'touch'
                      // A selected block: a finger drags it straight away.
                      const active = !touch || selected
                      const g: Gesture = {
                        kind: 'move',
                        pointerId: e.pointerId,
                        block,
                        x: e.clientX,
                        y: e.clientY,
                        active,
                        moved: false,
                        touch,
                        wasSelected: selected,
                        timers: [],
                      }
                      gesture.current = g
                      if (!touch) return
                      if (active) setBusy(true)
                      else {
                        g.timers.push(
                          setTimeout(() => {
                            g.active = true
                            setBusy(true)
                            buzz(10)
                          }, GRAB_MS),
                        )
                      }
                      // Held still long enough: its menu instead.
                      const { clientX: x, clientY: y, target } = e
                      g.timers.push(
                        setTimeout(() => {
                          if (gesture.current !== g || g.moved) return
                          g.timers.forEach(clearTimeout)
                          gesture.current = null
                          setBusy(false)
                          dropTouchClick(target)
                          buzz(20)
                          onBlockMenu(block, x, y)
                        }, MENU_MS),
                      )
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      // A finger's long press is timed above.
                      if (lastPointer.current !== 'touch') {
                        onBlockMenu(block, e.clientX, e.clientY)
                      }
                    }}
                    onClick={(e) => {
                      if (suppressClick.current) {
                        suppressClick.current = false
                        return
                      }
                      // The keyboard (Enter / Space) opens it; a click or a
                      // tap selects it first, then opens it.
                      if (e.detail === 0 || selected) onOpenBlock(block)
                      else onSelect(block.id)
                    }}
                    className={cn(
                      'absolute z-20 flex rounded-md px-2 py-0.5 text-left text-xs leading-tight shadow-xs outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                      tall ? 'flex-col' : 'items-center gap-2',
                      colorClass(block.color),
                      selected &&
                        'z-30 cursor-grab touch-none ring-2 ring-ring ring-offset-1 ring-offset-background',
                      editing && 'cursor-grabbing opacity-90 shadow-lg',
                    )}
                  >
                    <span className="min-w-0 truncate font-medium">
                      {block.title || 'Untitled'}
                    </span>
                    <span className="shrink-0 opacity-80 tabular-nums">
                      {clock(item.start)}–{clock(item.end)}
                    </span>
                    {selected &&
                      (['start', 'end'] as const).map((edge) => (
                        <span
                          key={edge}
                          aria-hidden
                          className={cn(
                            // A small grip; its hit area (`before`) is
                            // finger-sized on touch screens.
                            'absolute left-1/2 h-2 w-6 -translate-x-1/2 cursor-ns-resize touch-none rounded-full border border-ring bg-background shadow-sm before:absolute before:-inset-1.5 pointer-coarse:before:-inset-3',
                            edge === 'start' ? '-top-1' : '-bottom-1',
                          )}
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            if (e.button !== 0) return
                            gesture.current = {
                              kind: 'resize',
                              pointerId: e.pointerId,
                              touch: e.pointerType === 'touch',
                              block,
                              edge,
                            }
                            if (e.pointerType === 'touch') setBusy(true)
                          }}
                        />
                      ))}
                  </button>
                )
              }
              const task = item.task
              const tone = taskTone({ ...task, createdAt: task.dueAt }, now)
              const done = !!task.completedAt
              return (
                <div
                  key={item.key}
                  data-planner-item
                  style={style}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={cn(
                    'absolute z-20 flex items-center gap-1 overflow-hidden rounded-md pr-2 text-xs ring-1 ring-inset',
                    tone === 'due'
                      ? 'bg-warning text-amber-950 ring-transparent'
                      : tone === 'overdue'
                        ? 'bg-destructive text-white ring-transparent'
                        : 'bg-background ring-border',
                    done && 'text-muted-foreground line-through',
                  )}
                >
                  <button
                    type="button"
                    aria-label={done ? 'Done' : `Complete “${task.title}”`}
                    disabled={done}
                    onClick={() => onCompleteTask(task.id)}
                    className="flex h-full shrink-0 items-center px-1.5 outline-none hover:text-success focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {done ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      <CircleIcon className="size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:underline"
                  >
                    <span className="truncate">{task.title}</span>
                    <span className="shrink-0 opacity-80 tabular-nums">
                      {clock(item.start)}
                    </span>
                  </button>
                </div>
              )
            })}

            {isToday && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 z-30 border-t-2 border-destructive"
                style={{ top: minutesOf(now) * perMinute }}
              >
                <span className="absolute -top-1.25 -left-1.25 size-2 rounded-full bg-destructive" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
