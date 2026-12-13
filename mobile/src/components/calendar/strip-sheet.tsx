import AsyncStorage from '@react-native-async-storage/async-storage'
import { format } from 'date-fns'
import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { Pressable, View } from 'react-native'

import type { CalendarEvent } from '@/db/schema'
import { CALENDAR_COLORS, DEFAULT_COLOR } from '@/lib/calendar/colors'
import type { CalendarColor } from '@/lib/calendar/colors'
import { isoDay, parseDay } from '@/lib/calendar/layout'
import { eventInput } from '@/lib/calendar/schemas'
import type { EventInput } from '@/lib/calendar/schemas'
import { pickDay } from '~/ui/date'
import { Sheet } from '~/ui/overlays'
import { Button, Field, Icon, Input, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** The strip colours as on the web (Tailwind's shades): fill, text. */
export const STRIP_COLORS: Record<CalendarColor, [string, string]> = {
  red: ['#ef4444', '#ffffff'],
  orange: ['#f97316', '#ffffff'],
  amber: ['#fbbf24', '#451a03'],
  yellow: ['#fde047', '#422006'],
  lime: ['#a3e635', '#1a2e05'],
  green: ['#16a34a', '#ffffff'],
  emerald: ['#10b981', '#ffffff'],
  teal: ['#14b8a6', '#ffffff'],
  cyan: ['#22d3ee', '#083344'],
  sky: ['#0ea5e9', '#ffffff'],
  blue: ['#2563eb', '#ffffff'],
  indigo: ['#6366f1', '#ffffff'],
  violet: ['#8b5cf6', '#ffffff'],
  pink: ['#ec4899', '#ffffff'],
  stone: ['#78716c', '#ffffff'],
}

export function stripColor(key: string): [string, string] {
  return STRIP_COLORS[key as CalendarColor] ?? STRIP_COLORS[DEFAULT_COLOR]
}

const COLOR_KEY = 'calendar:color'

/** "Mon 3 Nov", or "Mon 3 – Wed 5 Nov (3 days)". */
export function rangeLabel(start: string, end: string) {
  const a = parseDay(start)
  if (start === end) return format(a, 'EEE d MMM yyyy')
  const b = parseDay(end)
  const days = Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1
  return `${format(a, 'EEE d MMM')} – ${format(b, 'EEE d MMM yyyy')} (${days} days)`
}

export type StripDraft = { event?: CalendarEvent; start: string; end: string }

/** New / edit strip (the web's event dialog): name, colour; the days come
 * from the grid, and can be changed here. */
export function StripSheet(props: ComponentProps<typeof StripForm>) {
  return props.draft ? <StripForm {...props} /> : null
}

function StripForm({
  draft,
  onClose,
  onSave,
  onDelete,
}: {
  draft: StripDraft | null
  onClose: () => void
  onSave: (input: EventInput, event?: CalendarEvent) => Promise<boolean>
  onDelete: (event: CalendarEvent) => void
}) {
  const { c } = useTheme()
  const [title, setTitle] = useState(draft?.event?.title ?? '')
  const [color, setColor] = useState<CalendarColor>(
    (draft?.event?.color as CalendarColor | undefined) ?? DEFAULT_COLOR,
  )
  const [start, setStart] = useState(draft?.start ?? '')
  const [end, setEnd] = useState(draft?.end ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // A new strip starts with the colour last used.
  const isNew = !draft?.event
  useEffect(() => {
    if (!isNew) return
    void AsyncStorage.getItem(COLOR_KEY).then((saved) => {
      if (saved) setColor(saved as CalendarColor)
    })
  }, [isNew])

  async function changeDay(which: 'start' | 'end') {
    const picked = await pickDay(parseDay(which === 'start' ? start : end))
    if (!picked) return
    const day = isoDay(picked)
    if (which === 'start') {
      setStart(day)
      if (day > end) setEnd(day)
    } else {
      setEnd(day)
      if (day < start) setStart(day)
    }
  }

  async function save() {
    const parsed = eventInput.safeParse({ title, color, startDay: start, endDay: end })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the strip')
      return
    }
    setBusy(true)
    if (!draft?.event) void AsyncStorage.setItem(COLOR_KEY, color)
    const ok = await onSave(parsed.data, draft?.event)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={draft !== null}
      onClose={onClose}
      title={draft?.event ? 'Edit strip' : 'New strip'}
      description={start ? rangeLabel(start, end) : undefined}
      footer={
        <>
          {draft?.event && (
            <Button variant="outline" icon="trash-2" onPress={() => onDelete(draft.event!)} />
          )}
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name" error={error}>
        <Input
          value={title}
          onChangeText={setTitle}
          placeholder="Optional"
          autoFocus={!draft?.event}
          returnKeyType="done"
          onSubmitEditing={save}
        />
      </Field>
      <Field label="Colour">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CALENDAR_COLORS.map((option) => {
            const [fill, text] = STRIP_COLORS[option.key]
            const on = option.key === color
            return (
              <Pressable
                key={option.key}
                accessibilityLabel={option.label}
                accessibilityState={{ selected: on }}
                onPress={() => setColor(option.key)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: fill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: on ? 3 : 0,
                  borderColor: c.foreground,
                }}
              >
                {on && <Icon name="check" size={16} color={text} />}
              </Pressable>
            )
          })}
        </View>
      </Field>
      <Field label="Days">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button variant="outline" style={{ flex: 1 }} onPress={() => void changeDay('start')}>
            {start ? format(parseDay(start), 'EEE d MMM') : 'From'}
          </Button>
          <Text variant="muted" style={{ alignSelf: 'center' }}>
            to
          </Text>
          <Button variant="outline" style={{ flex: 1 }} onPress={() => void changeDay('end')}>
            {end ? format(parseDay(end), 'EEE d MMM') : 'To'}
          </Button>
        </View>
      </Field>
    </Sheet>
  )
}
