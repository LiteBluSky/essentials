import { queryOptions } from '@tanstack/react-query'
import { createServerFn } from '@tanstack/react-start'

import { blockInput, updateBlockInput } from '@/lib/calendar/blocks'
import {
  byId,
  eventInput,
  eventRef,
  updateEventInput,
} from '@/lib/calendar/schemas'
import {
  editBlock,
  editEvent,
  inProfile,
  insertBlock,
  insertEvent,
  loadCalendar,
  loadOtherCalendars,
  removeBlock,
  removeEvent,
} from './calendar.server'

// No auth by design (see CLAUDE.md).

export const getCalendar = createServerFn({ method: 'GET' }).handler(() =>
  loadCalendar(),
)

export const calendarQueryOptions = queryOptions({
  queryKey: ['calendar', 'data'],
  queryFn: () => getCalendar(),
})

export const getOtherCalendars = createServerFn({ method: 'GET' }).handler(() =>
  loadOtherCalendars(),
)

/** The other profiles' calendars (the "all profiles" view; fetched in the
 * browser only when that's on). */
export const otherCalendarsQueryOptions = queryOptions({
  queryKey: ['calendar', 'others'],
  queryFn: () => getOtherCalendars(),
  staleTime: 30_000,
})

export const createEvent = createServerFn({ method: 'POST' })
  .validator(eventInput)
  .handler(({ data }) => insertEvent(data))

export const updateEvent = createServerFn({ method: 'POST' })
  .validator(updateEventInput)
  .handler(async ({ data: { id, profile, ...input } }) => {
    await inProfile(profile, () => editEvent(id, input))
  })

export const deleteEvent = createServerFn({ method: 'POST' })
  .validator(eventRef)
  .handler(async ({ data }) => {
    await inProfile(data.profile, () => removeEvent(data.id))
  })

// The day planner's time blocks (this profile's only).

export const createBlock = createServerFn({ method: 'POST' })
  .validator(blockInput)
  .handler(({ data }) => insertBlock(data))

export const updateBlock = createServerFn({ method: 'POST' })
  .validator(updateBlockInput)
  .handler(async ({ data: { id, ...input } }) => {
    await editBlock(id, input)
  })

export const deleteBlock = createServerFn({ method: 'POST' })
  .validator(byId)
  .handler(async ({ data }) => {
    await removeBlock(data.id)
  })
