import { asc, eq, isNotNull } from 'drizzle-orm'

import { db, listProfiles, profileHandle, withDatabase } from '@/db'
import { calendarBlocks, calendarEvents, tasks } from '@/db/schema'
import type { BlockInput } from '@/lib/calendar/blocks'
import type { EventInput } from '@/lib/calendar/schemas'

// Server-only DB helpers. Only import from *.functions.ts.

/** Every strip and time block, plus the tasks with a due date (shown on
 * their day; the browser works out which day, in its timezone). */
export async function loadCalendar() {
  const [events, blocks, dated] = await Promise.all([
    db
      .select()
      .from(calendarEvents)
      .orderBy(asc(calendarEvents.startDay), asc(calendarEvents.id)),
    db
      .select()
      .from(calendarBlocks)
      .orderBy(
        asc(calendarBlocks.day),
        asc(calendarBlocks.startMinute),
        asc(calendarBlocks.id),
      ),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        dueAt: tasks.dueAt,
        completedAt: tasks.completedAt,
      })
      .from(tasks)
      .where(isNotNull(tasks.dueAt)),
  ])
  return {
    events,
    blocks,
    tasks: dated.filter((t): t is typeof t & { dueAt: Date } => !!t.dueAt),
  }
}

export async function insertEvent(input: EventInput) {
  const [row] = await db
    .insert(calendarEvents)
    .values(input)
    .returning({ id: calendarEvents.id })
  return row
}

export async function editEvent(id: number, input: EventInput) {
  await db.update(calendarEvents).set(input).where(eq(calendarEvents.id, id))
}

export async function removeEvent(id: number) {
  await db.delete(calendarEvents).where(eq(calendarEvents.id, id))
}

export async function insertBlock(input: BlockInput) {
  const [row] = await db
    .insert(calendarBlocks)
    .values(input)
    .returning({ id: calendarBlocks.id })
  return row
}

export async function editBlock(id: number, input: BlockInput) {
  await db.update(calendarBlocks).set(input).where(eq(calendarBlocks.id, id))
}

export async function removeBlock(id: number) {
  await db.delete(calendarBlocks).where(eq(calendarBlocks.id, id))
}

/** Runs `fn` in a profile (`undefined` = the one in use). */
export async function inProfile<T>(
  profile: number | null | undefined,
  fn: () => Promise<T>,
) {
  if (profile === undefined) return fn()
  return withDatabase(await profileHandle(profile), fn)
}

/** Every other profile's calendar (strips + dated tasks), for the
 * Calendar's "all profiles" view. One that can't be reached comes back
 * empty with its error, so the rest still show. */
export async function loadOtherCalendars() {
  const others = (await listProfiles()).filter((p) => !p.active)
  return Promise.all(
    others.map(async ({ id, name }) => {
      try {
        const data = await inProfile(id, loadCalendar)
        return { id, name, ...data, error: null }
      } catch (error) {
        return {
          id,
          name,
          events: [],
          blocks: [],
          tasks: [],
          error: error instanceof Error ? error.message : String(error),
        }
      }
    }),
  )
}
