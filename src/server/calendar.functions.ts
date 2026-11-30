import { queryOptions } from '@tanstack/react-query'
import { createServerFn } from '@tanstack/react-start'

import { eventInput, eventRef, updateEventInput } from '@/lib/calendar/schemas'
import {
  editEvent,
  inProfile,
  insertEvent,
  loadCalendar,
  loadOtherCalendars,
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
