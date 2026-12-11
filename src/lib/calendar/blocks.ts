import { z } from 'zod'

import { COLOR_KEYS } from './colors'
import { day } from './schemas'

// The day planner's time blocks (see `calendarBlocks` in db/schema.ts):
// shared schemas and pure helpers. Times are minutes from local midnight.

export const DAY_MINUTES = 24 * 60

/** The grid's step choices (minutes); 15 by default. */
export const STEPS = [5, 10, 15, 30, 60] as const
export type Step = (typeof STEPS)[number]
export const DEFAULT_STEP: Step = 15

const minute = z.number().int().min(0).max(DAY_MINUTES)

const blockFields = z.object({
  title: z.string().trim().max(200),
  color: z.enum(COLOR_KEYS),
  day,
  startMinute: minute,
  endMinute: minute,
  /** Minutes before it starts to push it; null = no reminder. */
  remindMinutes: z
    .number()
    .int()
    .min(0)
    .max(7 * DAY_MINUTES)
    .nullable(),
})

const inOrder = (v: { startMinute: number; endMinute: number }) =>
  v.startMinute < v.endMinute
const ORDER = { message: 'It ends before it starts', path: ['endMinute'] }

export const blockInput = blockFields.refine(inOrder, ORDER)
export type BlockInput = z.infer<typeof blockInput>

export const updateBlockInput = blockFields
  .extend({ id: z.number().int().positive() })
  .refine(inOrder, ORDER)

/** When to push a block (minutes before it starts), like Tasks'. */
export const BLOCK_REMIND_OPTIONS: Array<{
  value: number | null
  label: string
}> = [
  { value: 0, label: 'When it starts' },
  { value: 5, label: '5 minutes before' },
  { value: 10, label: '10 minutes before' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 120, label: '2 hours before' },
  { value: DAY_MINUTES, label: '1 day before' },
  { value: null, label: 'No reminder' },
]

/** What a block was (or is to be) reminded for: moving it or changing its
 * reminder makes a new one. */
export function remindKey(b: {
  day: string
  startMinute: number
  remindMinutes: number | null
}) {
  return `${b.day} ${b.startMinute} ${b.remindMinutes}`
}

/** 570 → "09:30" (1440 → "24:00"). */
export function clock(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** "09:30" → 570; null when it isn't a time. "24:00" is the day's end. */
export function parseClock(text: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!match) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return Number(match[2]) < 60 && minutes <= DAY_MINUTES ? minutes : null
}

/** "1 h 30 min", "45 min". */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'
}

/** Rounds down to the step. */
export function snap(minutes: number, step: number) {
  return Math.max(0, Math.min(DAY_MINUTES, Math.floor(minutes / step) * step))
}

/** Something drawn in the day's grid, from `start` to `end` (minutes). */
export type Timed = { key: string; start: number; end: number }

/**
 * Side by side where they overlap: each item gets a column (the first free
 * one) within its group of overlapping items, and the group's column count,
 * so it's drawn `1 / columns` wide.
 */
export function layoutDay<T extends Timed>(
  items: Array<T>,
): Array<T & { column: number; columns: number }> {
  const sorted = [...items].sort(
    (a, b) => a.start - b.start || b.end - a.end || a.key.localeCompare(b.key),
  )
  const out: Array<T & { column: number; columns: number }> = []
  let group: Array<T & { column: number; columns: number }> = []
  let groupEnd = -1
  const close = () => {
    const columns = Math.max(1, ...group.map((g) => g.column + 1))
    for (const g of group) g.columns = columns
    out.push(...group)
    group = []
  }
  for (const item of sorted) {
    if (item.start >= groupEnd && group.length) close()
    const busy = new Set(
      group.filter((g) => g.end > item.start).map((g) => g.column),
    )
    let column = 0
    while (busy.has(column)) column++
    group.push({ ...item, column, columns: 1 })
    groupEnd = Math.max(groupEnd, item.end)
  }
  if (group.length) close()
  return out
}
