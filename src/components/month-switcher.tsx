import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'

import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { useShortcutLabels } from '@/lib/shortcuts'
import type { ShortcutId } from '@/lib/shortcuts'

/**
 * The month shown and the buttons to change it, alike in Calendar and
 * Finances: the month as the page's title, then ‹ Today › (or This month).
 */
export function MonthSwitcher({
  label,
  onPrev,
  onNext,
  onToday,
  todayLabel,
  todayDisabled,
  keys,
}: {
  label: string
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  /** "Today", "This month" */
  todayLabel: string
  todayDisabled?: boolean
  keys: { prev: ShortcutId; next: ShortcutId; today: ShortcutId }
}) {
  const keyLabel = useShortcutLabels()
  return (
    <>
      <h1 className="min-w-0 truncate text-lg font-medium">{label}</h1>
      <ButtonGroup aria-label="Month">
        <Hint label={`Previous month (${keyLabel(keys.prev)})`}>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={onPrev}
          >
            <ChevronLeftIcon />
          </Button>
        </Hint>
        <Button variant="outline" disabled={todayDisabled} onClick={onToday}>
          {todayLabel}
        </Button>
        <Hint label={`Next month (${keyLabel(keys.next)})`}>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={onNext}
          >
            <ChevronRightIcon />
          </Button>
        </Hint>
      </ButtonGroup>
    </>
  )
}
