/**
 * Calendar (the web app's /calendar): a month of coloured strips laid out
 * by the shared `layoutWeeks`, plus dated tasks. Adding: tap the first day,
 * then the last (the same day again = one day). A tap on a strip edits it
 * (a task's opens it in Tasks); a long press on a day offers its tasks.
 */
import { useQuery } from '@tanstack/react-query'
import { addMonths, format, startOfMonth } from 'date-fns'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import type { CalendarEvent } from '@/db/schema'
import { isoDay, layoutWeeks, monthWeeks, orderedRange, parseDay } from '@/lib/calendar/layout'
import type { Slot, Strip } from '@/lib/calendar/layout'
import type { EventInput } from '@/lib/calendar/schemas'
import {
  calendarQueryOptions,
  createEvent,
  deleteEvent,
  updateEvent,
} from '@/server/calendar.functions'
import { AppScreen, useHeaderActions } from '~/components/app-screen'
import { StripSheet, rangeLabel, stripColor } from '~/components/calendar/strip-sheet'
import type { StripDraft } from '~/components/calendar/strip-sheet'
import { useConnected } from '~/components/needs-database'
import { confirmDelete } from '~/components/tree'
import { openTarget } from '~/lib/open'
import { useAction } from '~/lib/use-action'
import { Sheet, useMenu } from '~/ui/overlays'
import { Badge, Button, Empty, Spinner, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const KEY = ['calendar', 'data']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const LANE = 18
const DAY_NUMBER = 24
const MAX_LANES = 4

export default function CalendarScreen() {
  return (
    <AppScreen>
      <Calendar />
    </AppScreen>
  )
}

function Calendar() {
  const { c } = useTheme()
  const connected = useConnected()
  const openMenu = useMenu()
  const query = useQuery({ ...calendarQueryOptions, enabled: connected })
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [anchor, setAnchor] = useState<string | null>(null)
  const [draft, setDraft] = useState<StripDraft | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [width, setWidth] = useState(0)
  const today = isoDay(new Date())

  const strips = useMemo<Array<Strip>>(() => {
    if (!query.data) return []
    return [
      ...query.data.events.map((e) => ({
        key: `event-${e.id}`,
        kind: 'event' as const,
        id: e.id,
        title: e.title,
        start: e.startDay,
        end: e.endDay,
        color: e.color,
      })),
      ...query.data.tasks.map((t) => {
        const day = isoDay(t.dueAt)
        return {
          key: `task-${t.id}`,
          kind: 'task' as const,
          id: t.id,
          title: t.title,
          start: day,
          end: day,
          done: t.completedAt !== null,
        }
      }),
    ]
  }, [query.data])
  const weeks = useMemo(() => monthWeeks(month), [month])
  const lanes = useMemo(() => layoutWeeks(weeks, strips), [weeks, strips])
  const monthKey = format(month, 'yyyy-MM')

  const save = useAction(
    async (input: EventInput, event?: CalendarEvent) => {
      if (event) await updateEvent({ data: { ...input, id: event.id } })
      else await createEvent({ data: input })
      return true
    },
    { invalidate: [KEY], failure: "Couldn't save the strip" },
  )
  const remove = useAction((id: number) => deleteEvent({ data: { id } }), {
    invalidate: [KEY],
    failure: "Couldn't delete it",
  })

  useHeaderActions([
    { icon: 'list', label: 'Strip list', onPress: () => setListOpen(true) },
    {
      icon: 'plus',
      label: 'New strip',
      onPress: () => setDraft({ start: anchor ?? today, end: anchor ?? today }),
    },
  ])

  function tapDay(day: string) {
    if (anchor === null) {
      setAnchor(day)
      return
    }
    const { from, to } = orderedRange(anchor, day)
    setAnchor(null)
    setDraft({ start: from, end: to })
  }

  function dayMenu(day: string) {
    openMenu({
      title: format(parseDay(day), 'EEEE d MMMM'),
      items: [
        { label: 'New strip', icon: 'plus', onPress: () => setDraft({ start: day, end: day }) },
        {
          label: "That day's tasks",
          icon: 'check-square',
          onPress: () => router.navigate(`/tasks?day=${day}`),
        },
      ],
    })
  }

  function tapStrip(strip: Strip) {
    if (strip.kind === 'task') {
      openTarget({ app: 'tasks', kind: 'item', id: strip.id })
      return
    }
    const event = query.data?.events.find((e) => e.id === strip.id)
    if (event) setDraft({ event, start: event.startDay, end: event.endDay })
  }

  function askDelete(event: CalendarEvent) {
    confirmDelete(`Delete "${event.title || 'this strip'}"?`, rangeLabel(event.startDay, event.endDay), async () => {
      await remove.run(event.id)
      setDraft(null)
    })
  }

  if (!query.data) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  const cell = width / 7

  function renderStrip(slot: Slot, day: number, lane: number) {
    if (slot === null || slot === 'covered') return null
    const { strip, span, continued, continues } = slot
    const [fill, text] =
      strip.kind === 'event' ? stripColor(strip.color ?? '') : [c.background, c.foreground]
    return (
      <Pressable
        key={`${strip.key}-${day}`}
        onPress={() => tapStrip(strip)}
        style={[
          styles.strip,
          {
            left: day * cell + 2,
            top: DAY_NUMBER + lane * LANE + 1,
            width: cell * span - 4,
            backgroundColor: fill,
            borderTopLeftRadius: continued ? 0 : 4,
            borderBottomLeftRadius: continued ? 0 : 4,
            borderTopRightRadius: continues ? 0 : 4,
            borderBottomRightRadius: continues ? 0 : 4,
          },
          strip.kind === 'task' && { borderWidth: 1, borderColor: c.border },
        ]}
      >
        <Text
          numberOfLines={1}
          style={{
            color: text,
            fontSize: 11,
            textDecorationLine: strip.done ? 'line-through' : 'none',
          }}
        >
          {strip.kind === 'task' ? (strip.done ? '✓ ' : '○ ') : ''}
          {strip.title}
        </Text>
      </Pressable>
    )
  }

  return (
    <>
      <View style={styles.monthRow}>
        <Text variant="title" style={{ flex: 1 }}>
          {format(month, 'MMMM yyyy')}
        </Text>
        <Button
          variant="ghost"
          size="icon"
          icon="chevron-left"
          accessibilityLabel="Previous month"
          onPress={() => setMonth((m) => addMonths(m, -1))}
        />
        <Button variant="outline" size="sm" onPress={() => setMonth(startOfMonth(new Date()))}>
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon"
          icon="chevron-right"
          accessibilityLabel="Next month"
          onPress={() => setMonth((m) => addMonths(m, 1))}
        />
      </View>
      {anchor && (
        <View style={styles.anchor}>
          <Badge>
            From {format(parseDay(anchor), 'EEE d MMM')}: tap the last day (or the same one)
          </Badge>
          <Button variant="ghost" size="sm" onPress={() => setAnchor(null)}>
            Cancel
          </Button>
        </View>
      )}
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}
        >
          <View style={{ flexDirection: 'row' }}>
            {WEEKDAYS.map((name, i) => (
              <Text
                key={name}
                variant="small"
                style={{
                  width: cell,
                  textAlign: 'center',
                  paddingVertical: 4,
                  fontWeight: i >= 5 ? '700' : '400',
                }}
              >
                {name}
              </Text>
            ))}
          </View>
          {width > 0 &&
            weeks.map((days) => {
              const count = Math.min(lanes.get(days[0])?.length ?? 0, MAX_LANES)
              return (
                <View key={days[0]} style={{ flexDirection: 'row' }}>
                  {days.map((day, d) => {
                    const slots = lanes.get(day) ?? []
                    const hidden = slots
                      .slice(MAX_LANES)
                      .filter((s) => s !== null && s !== 'covered').length
                    const inMonth = day.startsWith(monthKey)
                    const isToday = day === today
                    const picked = day === anchor
                    return (
                      <Pressable
                        key={day}
                        onPress={() => tapDay(day)}
                        onLongPress={() => dayMenu(day)}
                        style={{
                          width: cell,
                          minHeight: DAY_NUMBER + Math.max(count, 2) * LANE + 14,
                          borderRightWidth: StyleSheet.hairlineWidth,
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderLeftWidth: d === 5 ? 1.5 : 0,
                          borderColor: c.border,
                          backgroundColor: picked
                            ? c.secondary
                            : isToday
                              ? c.primary
                              : d >= 5
                                ? c.muted
                                : c.background,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            height: DAY_NUMBER,
                            padding: 4,
                            fontWeight: isToday ? '700' : '400',
                            color: isToday
                              ? c.primaryForeground
                              : inMonth
                                ? c.foreground
                                : c.mutedForeground,
                          }}
                        >
                          {Number(day.slice(8))}
                        </Text>
                        {hidden > 0 && (
                          <Text
                            variant="small"
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              left: 4,
                              fontSize: 10,
                            }}
                          >
                            +{hidden}
                          </Text>
                        )}
                      </Pressable>
                    )
                  })}
                  {days.map((day, d) =>
                    (lanes.get(day) ?? [])
                      .slice(0, MAX_LANES)
                      .map((slot, lane) => renderStrip(slot, d, lane)),
                  )}
                </View>
              )
            })}
        </View>
      </ScrollView>
      <StripSheet
        draft={draft}
        onClose={() => setDraft(null)}
        onSave={async (input, event) => (await save.run(input, event)) === true}
        onDelete={askDelete}
      />
      <StripList
        open={listOpen}
        onClose={() => setListOpen(false)}
        events={query.data.events}
        onPick={(event) => {
          setListOpen(false)
          setMonth(startOfMonth(parseDay(event.startDay)))
        }}
        onEdit={(event) => {
          setListOpen(false)
          setDraft({ event, start: event.startDay, end: event.endDay })
        }}
      />
    </>
  )
}

/** Every strip, earliest first, past ones dimmed (the web's strip list). */
function StripList({
  open,
  onClose,
  events,
  onPick,
  onEdit,
}: {
  open: boolean
  onClose: () => void
  events: Array<CalendarEvent>
  onPick: (event: CalendarEvent) => void
  onEdit: (event: CalendarEvent) => void
}) {
  const today = isoDay(new Date())
  return (
    <Sheet open={open} onClose={onClose} title="Strips">
      {events.length === 0 && <Text variant="muted">No strips yet: tap two days on the grid.</Text>}
      {events.map((event) => {
        const [fill] = stripColor(event.color)
        return (
          <Pressable
            key={event.id}
            onPress={() => onPick(event)}
            onLongPress={() => onEdit(event)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 8,
              opacity: event.endDay < today ? 0.5 : 1,
            }}
          >
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: fill }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1}>{event.title || 'Untitled'}</Text>
              <Text variant="small">{rangeLabel(event.startDay, event.endDay)}</Text>
            </View>
            <Button variant="ghost" size="icon" icon="edit-2" accessibilityLabel="Edit" onPress={() => onEdit(event)} />
          </Pressable>
        )
      })}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  anchor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  strip: {
    position: 'absolute',
    height: LANE - 2,
    justifyContent: 'center',
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
})
