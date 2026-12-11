import { Menu } from '@base-ui/react/menu'
import {
  CircleCheckIcon,
  EyeIcon,
  PaletteIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
} from 'lucide-react'
import { useMemo } from 'react'

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import type { CalendarBlock, CalendarEvent } from '@/db/schema'
import { CALENDAR_COLORS } from '@/lib/calendar/colors'
import type { CalendarColor } from '@/lib/calendar/colors'
import { cn } from '@/lib/utils'
import { Hint } from '@/components/hint'
import { DueSubmenu } from '@/components/tasks/task-tree'
import type { StripTask } from '@/hooks/calendar/use-strip-edit'

/** Where a strip's menu was asked for (viewport coordinates). */
export type StripMenuAt = {
  kind: 'event' | 'task'
  id: number
  x: number
  y: number
}

/**
 * A strip's actions, opened where it was right-clicked (or held, on touch):
 * Edit, Colour, Delete. Base UI's menu primitives rather than shadcn's
 * `DropdownMenuContent` / `ContextMenu`, because it's opened from code at a
 * point (the hold is timed by the grid: a shorter one grabs the strip), which
 * needs the positioner's `anchor`; the items are shadcn's.
 */
export function StripMenu({
  at,
  event,
  onClose,
  onEdit,
  onColor,
  onDelete,
}: {
  at: StripMenuAt | null
  event: CalendarEvent | null
  onClose: () => void
  onEdit: (event: CalendarEvent) => void
  onColor: (event: CalendarEvent, color: CalendarColor) => void
  onDelete: (event: CalendarEvent) => void
}) {
  return (
    <PointMenu at={at} open={at !== null && event !== null} onClose={onClose}>
      {event && (
        <>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => onEdit(event)}>
              <PencilIcon />
              Edit…
            </DropdownMenuItem>
            <ColorSubmenu
              current={event.color}
              onPick={(color) => onColor(event, color)}
            />
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onDelete(event)}
            >
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
    </PointMenu>
  )
}

/** A time block's actions (the day planner; right click / a long hold):
 * Edit, Colour, Delete, as a strip's. */
export function BlockMenu({
  at,
  block,
  onClose,
  onEdit,
  onColor,
  onDelete,
}: {
  at: { x: number; y: number } | null
  block: CalendarBlock | null
  onClose: () => void
  onEdit: (block: CalendarBlock) => void
  onColor: (block: CalendarBlock, color: CalendarColor) => void
  onDelete: (block: CalendarBlock) => void
}) {
  return (
    <PointMenu
      at={at && block ? { kind: 'event', id: block.id, ...at } : null}
      open={at !== null && block !== null}
      onClose={onClose}
    >
      {block && (
        <>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => onEdit(block)}>
              <PencilIcon />
              Edit…
            </DropdownMenuItem>
            <ColorSubmenu
              current={block.color}
              onPick={(color) => onColor(block, color)}
            />
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onDelete(block)}
            >
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
    </PointMenu>
  )
}

/** The colour swatches, as a submenu. */
function ColorSubmenu({
  current,
  onPick,
}: {
  current: string
  onPick: (color: CalendarColor) => void
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <PaletteIcon />
        Colour
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup className="grid grid-cols-5 gap-0.5">
          {CALENDAR_COLORS.map((color) => (
            <Hint label={color.label} key={color.key}>
              <DropdownMenuItem
                aria-label={color.label}
                className="justify-center p-1.5"
                onClick={() => onPick(color.key)}
              >
                <span
                  className={cn(
                    'size-5 rounded-full',
                    color.className,
                    color.key === current &&
                      'ring-2 ring-ring ring-offset-2 ring-offset-popover',
                  )}
                />
              </DropdownMenuItem>
            </Hint>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

/** A task strip's actions (right click / a long hold): Open, Complete or
 * Reopen, and Due › to move it to a quick day (Tasks' own submenu). */
export function TaskStripMenu({
  at,
  task,
  onClose,
  onOpen,
  onComplete,
}: {
  at: StripMenuAt | null
  task: StripTask | null
  onClose: () => void
  onOpen: (task: StripTask) => void
  onComplete: (task: StripTask) => void
}) {
  const done = task?.completedAt != null
  return (
    <PointMenu at={at} open={at !== null && task !== null} onClose={onClose}>
      {task && (
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => onOpen(task)}>
            <EyeIcon />
            Open
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onComplete(task)}>
            {done ? <RotateCcwIcon /> : <CircleCheckIcon />}
            {done ? 'Reopen' : 'Complete'}
          </DropdownMenuItem>
          {!done && <DueSubmenu task={task} />}
        </DropdownMenuGroup>
      )}
    </PointMenu>
  )
}

/** Base UI's menu, opened from code at a point (its trigger is hidden). */
function PointMenu({
  at,
  open,
  onClose,
  children,
}: {
  at: StripMenuAt | null
  open: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const anchor = useMemo(
    () =>
      at && {
        getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0),
      },
    [at],
  )
  return (
    <Menu.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      {/* Never seen or reached: a top-level menu gets its place in the
          floating tree from its trigger, and without one a submenu
          (Colour, Due) counts as its sibling and closes it on opening. */}
      <Menu.Trigger
        aria-hidden
        tabIndex={-1}
        className="pointer-events-none fixed size-0 opacity-0"
        style={at ? { left: at.x, top: at.y } : undefined}
      />
      <Menu.Portal>
        <Menu.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={4}
          className="isolate z-50 outline-none"
        >
          <Menu.Popup
            finalFocus={false}
            className="z-50 max-h-(--available-height) min-w-40 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
