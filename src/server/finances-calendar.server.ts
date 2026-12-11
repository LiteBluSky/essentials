import { and, asc, gte, inArray, lte } from 'drizzle-orm'

import { db } from '@/db'
import { calendarBlocks, calendarEvents } from '@/db/schema'

// Server-only: what's on the user's Calendar on given days (the strips over
// them and their time blocks), so a money entry can be categorized by what
// was going on then: a beer during a "Holiday" strip is travel, lunch in a
// "Client visit" block is work. Read straight from the Calendar's tables,
// like the Calendar reads Tasks'. Only the profile in use.

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

/** Each day's calendar in words ("strip "Holiday" (20 Dec–27 Dec)", "time
 * block "Team dinner" 20:00–23:00"); a day with nothing on is left out. */
export async function calendarOnDays(
  days: ReadonlyArray<string>,
): Promise<Map<string, Array<string>>> {
  const out = new Map<string, Array<string>>()
  const unique = [...new Set(days)].sort()
  if (unique.length === 0) return out
  const [strips, blocks] = await Promise.all([
    db
      .select()
      .from(calendarEvents)
      .where(
        and(
          lte(calendarEvents.startDay, unique[unique.length - 1]),
          gte(calendarEvents.endDay, unique[0]),
        ),
      )
      .orderBy(asc(calendarEvents.startDay)),
    db
      .select()
      .from(calendarBlocks)
      .where(inArray(calendarBlocks.day, unique))
      .orderBy(asc(calendarBlocks.startMinute)),
  ])
  for (const day of unique) {
    const lines = [
      ...strips
        .filter((s) => s.title.trim() && s.startDay <= day && s.endDay >= day)
        .map((s) =>
          s.startDay === s.endDay
            ? `strip "${s.title}" (that day)`
            : `strip "${s.title}" (${s.startDay} to ${s.endDay})`,
        ),
      ...blocks
        .filter((b) => b.day === day && b.title.trim())
        .map(
          (b) =>
            `time block "${b.title}" ${clock(b.startMinute)}–${clock(b.endMinute)}`,
        ),
    ]
    if (lines.length) out.set(day, lines)
  }
  return out
}

/** The rule both categorizers follow, said once. */
export const CALENDAR_CATEGORY_RULE =
  "Use the user's calendar on the entry's day as context: when what they were doing then explains the spending, categorize by it (a beer or a meal during a holiday / trip strip is travel; lunch during a work trip or a client meeting goes under a work category if the user has one). A time block only counts if the entry plausibly happened in it (same kind of thing, or at that time). Everyday spending that would happen anyway (rent, groceries at home, a subscription) keeps its usual category."
