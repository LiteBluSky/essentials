import { CircleCheckIcon, CircleIcon } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import type { DayButtonProps, DayProps } from 'react-day-picker'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import type { CalendarEvent } from '@/db/schema'
import type {
  StripEdge,
  StripEdit,
  StripTask,
} from '@/hooks/calendar/use-strip-edit'
import { cn } from '@/lib/utils'
import { clock } from '@/lib/calendar/blocks'
import { colorClass } from '@/lib/calendar/colors'
import { WEEK_STARTS_ON, layoutWeeks, monthWeeks } from '@/lib/calendar/layout'
import type { Slot, Strip } from '@/lib/calendar/layout'
import { Hint } from '@/components/hint'

// The Calendar app's month: shadcn's Calendar (react-day-picker) stretched
// over the page, each day cell holding its lanes of strips. A strip is drawn
// once per week, in its first day there, as wide as the days it covers;
// the days it passes over keep an empty lane so everything lines up.
// Strips are moved and resized with the pointer (use-strip-edit.ts): the
// selected one shows a handle at each end.

type GridContextValue = {
  slots: Map<string, Array<Slot>>
  selection: { from: string; to: string } | null
  onDayPointerDown: (day: string, e: React.PointerEvent) => void
  /** Right click on a day (its menu). */
  onDayContextMenu: (day: string, e: React.MouseEvent) => void
  /** A task strip was clicked (it opens in Tasks). */
  onOpenStrip: (strip: Strip) => void
  /** A time block's menu (right click / a long press), at the point. */
  onBlockMenu: (id: number, x: number, y: number) => void
  /** The strips' events by id, and moving / resizing / selecting them. */
  events: Map<number, CalendarEvent>
  /** This profile's dated tasks by id (their strips move to another day). */
  tasks: Map<number, StripTask>
  /** A task strip's ○ clicked: complete / reopen it. */
  onCompleteTask: (task: StripTask) => void
  edit: StripEdit
}

const GridContext = createContext<GridContextValue | null>(null)

function useGrid() {
  const value = useContext(GridContext)
  if (!value) throw new Error('Outside MonthGrid')
  return value
}

export function MonthGrid({
  month,
  onMonthChange,
  strips,
  selection,
  onDayPointerDown,
  onDayContextMenu,
  onOpenStrip,
  onBlockMenu,
  events,
  tasks,
  onCompleteTask,
  edit,
}: {
  month: Date
  onMonthChange: (month: Date) => void
  strips: Array<Strip>
} & Omit<GridContextValue, 'slots'>) {
  const slots = useMemo(
    () => layoutWeeks(monthWeeks(month), strips),
    [month, strips],
  )
  return (
    <GridContext.Provider
      value={{
        slots,
        selection,
        onDayPointerDown,
        onDayContextMenu,
        onOpenStrip,
        onBlockMenu,
        events,
        tasks,
        onCompleteTask,
        edit,
      }}
    >
      <Calendar
        month={month}
        onMonthChange={onMonthChange}
        weekStartsOn={WEEK_STARTS_ON}
        fixedWeeks
        showOutsideDays
        hideNavigation
        // Makes the days focusable buttons (the arrows move between them);
        // what a click does is handled on the cell (pointer events).
        onDayClick={() => {}}
        className="size-full p-0"
        classNames={{
          root: 'size-full',
          months: 'size-full',
          month: 'flex size-full flex-col',
          month_caption: 'sr-only',
          month_grid: 'h-full w-full table-fixed border-collapse',
          weekdays: '',
          // Sat and Sun (weeks start on Monday) stand out a little.
          weekday:
            'pb-1 text-xs font-normal text-muted-foreground select-none nth-[n+6]:font-medium nth-[n+6]:text-foreground',
          week: '',
          day: '',
          // Today is drawn by DayCell: a square cell, colours inverted.
          today: '',
        }}
        components={{ Day: DayCell, DayButton: DayNumber }}
      />
    </GridContext.Provider>
  )
}

function DayCell({ day, modifiers, className, children, ...props }: DayProps) {
  const { slots, selection, onDayPointerDown, onDayContextMenu } = useGrid()
  const iso = day.isoDate
  const lanes = slots.get(iso) ?? []
  const selected =
    selection !== null && iso >= selection.from && iso <= selection.to
  const weekend = day.date.getDay() === 0 || day.date.getDay() === 6
  return (
    <td
      {...props}
      className={cn(
        className,
        // Grid lines as inset shadows, so cells stay exactly equal widths
        // and a strip spanning n days is n × 100% wide.
        'h-px p-0 align-top shadow-[inset_-1px_-1px_0_var(--color-border)] select-none first:shadow-[inset_1px_0_0_var(--color-border),inset_-1px_-1px_0_var(--color-border)]',
        // Friday's right edge, between the weekdays and the weekend, a
        // little bolder.
        day.date.getDay() === 5 &&
          'shadow-[inset_-2px_-1px_0_var(--color-border)]',
        // Weekends a touch greyer (muted is darker than the page in light
        // mode, lighter in dark); the other months' days greyer still.
        weekend && (modifiers.outside ? 'bg-muted/80' : 'bg-muted/50'),
        !weekend && modifiers.outside && 'bg-muted/30',
        selected && 'bg-primary/15',
        // Keyboard focus is on the day number, but shown on the whole day.
        'outline-ring -outline-offset-2 has-[[data-day-number]:focus-visible]:outline-2',
        // Today: the same square cell, colours inverted.
        modifiers.today &&
          (selected
            ? 'bg-primary/80 text-primary-foreground outline-primary-foreground'
            : 'bg-primary text-primary-foreground outline-primary-foreground'),
      )}
      // No iOS callout on a long press: that opens the day's menu.
      style={{ ...props.style, WebkitTouchCallout: 'none' }}
      onPointerDown={(e) => onDayPointerDown(iso, e)}
      onContextMenu={(e) => onDayContextMenu(iso, e)}
    >
      <div className="flex h-full min-h-20 max-lg:min-h-14 flex-col gap-0.5 pb-1">
        <div className="flex px-1 pt-1">{children}</div>
        {lanes.map((slot, lane) =>
          slot && slot !== 'covered' ? (
            <StripBar key={slot.strip.key} slot={slot} />
          ) : (
            <div key={lane} aria-hidden className="h-5 shrink-0" />
          ),
        )}
      </div>
    </td>
  )
}

function DayNumber({ day, modifiers, className, ...props }: DayButtonProps) {
  const ref = useRef<HTMLButtonElement>(null)
  // As shadcn's day button: follow DayPicker's keyboard focus.
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus()
  }, [modifiers.focused])
  return (
    <Button
      ref={ref}
      data-day-number
      variant="ghost"
      size="icon-xs"
      className={cn(
        className,
        // Its focus ring is drawn on the whole day (DayCell).
        'rounded-full font-normal tabular-nums focus-visible:border-transparent focus-visible:ring-0',
        modifiers.outside && !modifiers.today && 'text-muted-foreground',
        modifiers.today &&
          'text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground aria-expanded:bg-primary-foreground/15 aria-expanded:text-primary-foreground dark:hover:bg-primary-foreground/15',
      )}
      {...props}
    />
  )
}

function StripBar({ slot }: { slot: Exclude<Slot, null | 'covered'> }) {
  const { onOpenStrip, onBlockMenu, events, tasks, onCompleteTask, edit } =
    useGrid()
  const { strip, span, continued, continues } = slot
  const left = continued ? 0 : 3
  const right = continues ? 0 : 3
  const Icon = strip.done ? CircleCheckIcon : CircleIcon
  // A calendar strip (not a task) of the profile in use: it can be moved,
  // resized and has a menu. Another profile's opens its dialog instead.
  const event =
    strip.kind === 'event' && !strip.profile ? events.get(strip.id) : undefined
  // A task of the profile in use: a click opens it, its ○ ticks it off,
  // and an open one is dragged to another day.
  const task =
    strip.kind === 'task' && !strip.profile ? tasks.get(strip.id) : undefined
  const movable = event !== undefined || (task !== undefined && !strip.done)
  const other = strip.profile
  const block = strip.kind === 'block'
  const time = block && strip.minute !== undefined ? clock(strip.minute) : null
  const selected = event !== undefined && edit.selectedId === event.id
  const grabbed = movable && edit.grabbedKey === strip.key
  const dragging = movable && edit.preview?.key === strip.key
  return (
    <Hint
      label={
        other
          ? `${strip.title || 'Untitled'} · in ${other.name}`
          : block && strip.minute !== undefined && strip.endMinute !== undefined
            ? `${strip.title || 'Time block'} · ${clock(strip.minute)}–${clock(strip.endMinute)}`
            : strip.title || undefined
      }
    >
      <button
        type="button"
        data-strip={strip.kind}
        data-strip-key={strip.key}
        // A finger on a strip grabs it: not a swipe to the next app.
        data-no-swipe={movable ? '' : undefined}
        aria-pressed={event ? selected : undefined}
        // Drawn over the next days of the week (they keep an empty lane).
        style={{
          width: `calc(${span * 100}% - ${left + right}px)`,
          marginLeft: left,
          WebkitTouchCallout: 'none',
        }}
        className={cn(
          'relative z-10 flex h-5 shrink-0 items-center gap-1 rounded-sm px-1.5 text-left text-xs leading-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
          continued && 'rounded-l-none',
          continues && 'rounded-r-none',
          strip.kind !== 'task'
            ? colorClass(strip.color ?? '')
            : // Tasks wear Tasks' colours, filled like a strip: yellow on
              // the day, red once past; outlined grey otherwise.
              strip.tone === 'due'
              ? 'bg-warning text-amber-950'
              : strip.tone === 'overdue'
                ? 'bg-destructive text-white'
                : 'bg-muted text-foreground ring-1 ring-border ring-inset',
          strip.done && 'text-muted-foreground line-through',
          // Another profile's: a touch quieter, dashed.
          other && 'opacity-75 outline-1 outline-current/40 outline-dashed',
          // A time block: its colour, a touch lighter than a strip.
          block && 'opacity-80',
          movable && 'cursor-grab transition-[box-shadow,scale,opacity]',
          selected &&
            'z-20 ring-2 ring-ring ring-offset-1 ring-offset-background',
          (grabbed || dragging) &&
            'z-30 scale-[1.03] cursor-grabbing opacity-85 shadow-lg',
        )}
        onPointerDown={(e) => {
          if (event) edit.onStripPointerDown(event, e)
          else if (task && movable) edit.onTaskPointerDown(task, strip.start, e)
          // A task is opened, not the start of a new range.
          else e.stopPropagation()
        }}
        onContextMenu={
          event
            ? (e) => edit.onStripContextMenu('event', event.id, e)
            : block
              ? (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onBlockMenu(strip.id, e.clientX, e.clientY)
                }
              : task
                ? (e) => edit.onStripContextMenu('task', task.id, e)
                : (e) => {
                    // Not the day's menu: this strip's own dialog.
                    e.preventDefault()
                    e.stopPropagation()
                    onOpenStrip(strip)
                  }
        }
        onClick={(e) => {
          // A movable task opens on pointer up (use-strip-edit.ts); the
          // keyboard's Enter / Space opens it here.
          if (task && movable) {
            if (e.detail === 0) onOpenStrip(strip)
          } else if (!event) onOpenStrip(strip)
          // From the keyboard (Enter / Space): the pointer selects on its own.
          else if (e.detail === 0) edit.select(event.id)
        }}
      >
        {strip.kind === 'task' &&
          (task ? (
            // Ticks it off right here (not a drag, not opening it).
            <span
              aria-hidden
              data-task-check
              className="-m-1 flex shrink-0 cursor-pointer rounded-full p-1 hover:text-success"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onCompleteTask(task)
              }}
            >
              <Icon className="size-3" />
            </span>
          ) : (
            <Icon className="size-3 shrink-0" />
          ))}
        {other && (
          // The profile it's from, by its initial (its name in the hint).
          <span
            aria-label={`in ${other.name}`}
            className="shrink-0 font-semibold uppercase opacity-70"
          >
            {other.name.slice(0, 1)}
          </span>
        )}
        {time && (
          <span className="shrink-0 tabular-nums opacity-80">{time}</span>
        )}
        <span className="truncate">{strip.title}</span>
        {event && selected && !continued && (
          <StripHandle
            edge="start"
            onPointerDown={(e) => edit.onHandlePointerDown(event, 'start', e)}
          />
        )}
        {event && selected && !continues && (
          <StripHandle
            edge="end"
            onPointerDown={(e) => edit.onHandlePointerDown(event, 'end', e)}
          />
        )}
      </button>
    </Hint>
  )
}

/** A selected strip's end: drag it to make the strip longer or shorter. */
function StripHandle({
  edge,
  onPointerDown,
}: {
  edge: StripEdge
  onPointerDown: (e: React.PointerEvent) => void
}) {
  return (
    <span
      aria-hidden
      data-strip-handle={edge}
      className={cn(
        // The grip itself is small; its hit area (`before`) is finger-sized
        // on touch screens.
        'absolute top-1/2 h-4 w-2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full border border-ring bg-background shadow-sm before:absolute before:-inset-1.5 pointer-coarse:before:-inset-3',
        edge === 'start' ? '-left-1.5' : '-right-1.5',
      )}
      onPointerDown={onPointerDown}
    />
  )
}
