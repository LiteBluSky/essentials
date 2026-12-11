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
import { cn } from '@/lib/utils'

// The Calendar's day planner: one day as a column of times, like Outlook's
// day view. Time blocks (time set aside, `calendar_blocks`) and the tasks
// due that day sit at their times; strips over the day are listed above.
// Drag over the times (a click / tap: one step) to add a block.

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

  const items = useMemo(
    () =>
      layoutDay([
        ...blocks.map((block) => ({
          key: `block-${block.id}`,
          start: block.startMinute,
          end: block.endMinute,
          block,
          task: null,
        })),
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
    [blocks, dayTasks, step],
  )

  // Dragging over the times: from / to (minutes, snapped to the step).
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const minuteAt = (clientY: number) => {
    const top = laneRef.current?.getBoundingClientRect().top ?? 0
    return Math.min(DAY_MINUTES - step, snap((clientY - top) / perMinute, step))
  }
  const range = drag && {
    start: Math.min(drag.from, drag.to),
    end: Math.max(drag.from, drag.to) + step,
  }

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
            className="relative flex-1 cursor-cell touch-pan-y select-none"
            onPointerDown={(e) => {
              if (e.button !== 0) return
              const at = minuteAt(e.clientY)
              setDrag({ from: at, to: at })
              // A mouse drags; a finger only taps (moving it scrolls).
              if (e.pointerType !== 'touch') {
                e.currentTarget.setPointerCapture(e.pointerId)
              }
            }}
            onPointerMove={(e) => {
              if (!drag || e.pointerType === 'touch') return
              const at = minuteAt(e.clientY)
              if (at !== drag.to) setDrag({ ...drag, to: at })
            }}
            onPointerUp={() => {
              if (!range) return
              setDrag(null)
              onNewBlock(range.start, range.end)
            }}
            onPointerCancel={() => setDrag(null)}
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
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-planner-item
                    style={style}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onOpenBlock(block)}
                    className={cn(
                      'absolute z-20 flex overflow-hidden rounded-md px-2 py-0.5 text-left text-xs leading-tight shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                      tall ? 'flex-col' : 'items-center gap-2',
                      colorClass(block.color),
                    )}
                  >
                    <span className="truncate font-medium">
                      {block.title || 'Untitled'}
                    </span>
                    <span className="shrink-0 opacity-80 tabular-nums">
                      {clock(block.startMinute)}–{clock(block.endMinute)}
                    </span>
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
