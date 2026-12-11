import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'

import { Hint } from '@/components/hint'
import { DockActions } from '@/components/mobile-dock'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { useShortcutLabels } from '@/lib/shortcuts'
import type { ShortcutId } from '@/lib/shortcuts'

/**
 * The month shown and the buttons to change it, alike in Calendar and
 * Finances: the month as the page's title, then ‹ Today › (or This month).
 * On phones ‹ Today › sits at the bottom of the screen instead, in the
 * dock (`DockActions`), where the thumb reaches it.
 */
export function MonthSwitcher({
  label,
  onPrev,
  onNext,
  onToday,
  todayLabel,
  todayDisabled,
  keys,
  unit = 'month',
  after,
}: {
  label: string
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  /** "Today", "This month" */
  todayLabel: string
  todayDisabled?: boolean
  keys: { prev: ShortcutId; next: ShortcutId; today: ShortcutId }
  /** What ‹ › step through (the Calendar's day planner: days). */
  unit?: 'month' | 'day'
  /** Next to the buttons, wherever they are (Calendar's view toggle). */
  after?: React.ReactNode
}) {
  const keyLabel = useShortcutLabels()
  // One height for all three, on phones finger-sized (h-9) with the arrows
  // a little wider than tall, so ‹ Today › reads as one even control.
  const arrow = 'h-8 w-9 max-lg:h-9! max-lg:w-11!'
  // Once the dock has the phones' copy, the header's is for desktop only.
  const [docked, setDocked] = useState(false)
  const buttons = (inDock: boolean) => (
    <div
      className={cn(
        'flex items-center gap-2',
        !inDock && docked && 'max-lg:hidden',
      )}
    >
      <ButtonGroup aria-label={unit === 'day' ? 'Day' : 'Month'}>
        <Hint label={`Previous ${unit} (${keyLabel(keys.prev)})`}>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Previous ${unit}`}
            className={arrow}
            onClick={onPrev}
          >
            <ChevronLeftIcon />
          </Button>
        </Hint>
        <Button
          variant="outline"
          disabled={todayDisabled}
          className="h-8 max-lg:h-9! max-lg:px-3"
          onClick={onToday}
        >
          {todayLabel}
        </Button>
        <Hint label={`Next ${unit} (${keyLabel(keys.next)})`}>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Next ${unit}`}
            className={arrow}
            onClick={onNext}
          >
            <ChevronRightIcon />
          </Button>
        </Hint>
      </ButtonGroup>
      {after}
    </div>
  )
  return (
    <>
      <h1 className="min-w-0 truncate text-lg font-medium">{label}</h1>
      {buttons(false)}
      <DockActions onReady={setDocked}>{buttons(true)}</DockActions>
    </>
  )
}
