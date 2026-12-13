import { format } from 'date-fns'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { Pressable, View } from 'react-native'

import type { FinanceSubscription } from '@/db/schema'
import { isoDay, parseDay } from '@/lib/calendar/layout'
import { category } from '@/lib/finances/categories'
import type { EntryKind } from '@/lib/finances/categories'
import { DEFAULT_CURRENCY, centsToInput, formatMoney, parseAmount } from '@/lib/finances/money'
import type { Currency } from '@/lib/finances/money'
import { EVERY, describeSchedule, monthlyAmount, upcoming } from '@/lib/finances/schedule'
import type { Every, Pattern, Schedule, Weekend } from '@/lib/finances/schedule'
import { subscriptionInput } from '@/lib/finances/schemas'
import type { SubscriptionInput } from '@/lib/finances/schemas'
import { CURRENCY_OPTIONS, categoryOptions } from '~/components/finances/shared'
import { pickDay } from '~/ui/date'
import { Select, Sheet } from '~/ui/overlays'
import { Button, Card, Field, Input, Segmented, SectionTitle, Separator, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const scheduleOf = (s: FinanceSubscription): Schedule => ({
  startDay: s.startDay,
  every: s.every,
  interval: s.interval,
  patterns: (s.patterns ?? []) as Array<Pattern>,
  weekend: s.weekend,
  endDay: s.endDay,
  endAfter: s.endAfter,
})

/** Recurring money in and out: each with its schedule in words and the
 * next day; tap to edit. Each day it falls due waits in To accept. */
export function RecurringPanel({
  subscriptions,
  today,
  onSave,
  onDelete,
}: {
  subscriptions: Array<FinanceSubscription>
  today: string
  onSave: (input: SubscriptionInput, sub: FinanceSubscription | null) => Promise<boolean>
  onDelete: (sub: FinanceSubscription) => void
}) {
  const { c } = useTheme()
  const [editing, setEditing] = useState<FinanceSubscription | 'new' | null>(null)
  const groups: Array<[string, EntryKind]> = [
    ['Income', 'income'],
    ['Expenses', 'expense'],
  ]
  const monthly = (kind: EntryKind) =>
    subscriptions
      .filter((s) => s.kind === kind && s.currency === 'EUR')
      .reduce((sum, s) => sum + monthlyAmount({ ...scheduleOf(s), cents: s.cents }), 0)
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text variant="muted">
          About {formatMoney(monthly('income'))} in and {formatMoney(monthly('expense'))} out a month
          (euros).
        </Text>
      </Card>
      {groups.map(([title, kind]) => {
        const list = subscriptions.filter((s) => s.kind === kind)
        if (list.length === 0) return null
        return (
          <Card key={kind} style={{ gap: 0 }}>
            <SectionTitle>{title}</SectionTitle>
            {list.map((s, i) => {
              const next = upcoming(scheduleOf(s), today, s.chargedDay).at(0)
              return (
                <View key={s.id}>
                  {i > 0 && <Separator />}
                  <Pressable onPress={() => setEditing(s)} style={{ paddingVertical: 10, gap: 2 }}>
                    <View style={{ flexDirection: 'row' }}>
                      <Text style={{ flex: 1 }} numberOfLines={1}>
                        {s.name}
                      </Text>
                      <Text style={{ color: kind === 'income' ? c.success : c.foreground }}>
                        {formatMoney(s.cents, s.currency)}
                      </Text>
                    </View>
                    <Text variant="small">
                      {describeSchedule(scheduleOf(s))}
                      {next ? ` · next ${format(parseDay(next), 'EEE d MMM')}` : ' · ended'}
                    </Text>
                  </Pressable>
                </View>
              )
            })}
          </Card>
        )
      })}
      <Button variant="outline" icon="plus" onPress={() => setEditing('new')}>
        New recurring
      </Button>
      <RecurringSheet
        editing={editing}
        today={today}
        onClose={() => setEditing(null)}
        onSave={(input) => onSave(input, editing === 'new' ? null : editing)}
        onDelete={(sub) => {
          setEditing(null)
          onDelete(sub)
        }}
      />
    </View>
  )
}

const EVERY_LABEL: Record<Every, string> = { day: 'days', week: 'weeks', month: 'months', year: 'years' }

function RecurringSheet(props: ComponentProps<typeof RecurringForm>) {
  return props.editing ? <RecurringForm {...props} /> : null
}

function RecurringForm({
  editing,
  today,
  onClose,
  onSave,
  onDelete,
}: {
  editing: FinanceSubscription | 'new' | null
  today: string
  onClose: () => void
  onSave: (input: SubscriptionInput) => Promise<boolean>
  onDelete: (sub: FinanceSubscription) => void
}) {
  const { c } = useTheme()
  const existing = editing !== 'new' ? editing : null
  const s = existing
  const [kind, setKind] = useState<EntryKind>((s?.kind as EntryKind | undefined) ?? 'expense')
  const [name, setName] = useState(s?.name ?? '')
  const [amount, setAmount] = useState(s ? centsToInput(s.cents) : '')
  const [currency, setCurrency] = useState<Currency>(
    (s?.currency as Currency | undefined) ?? DEFAULT_CURRENCY,
  )
  const [cat, setCat] = useState<string>(s?.category ?? 'subscriptions')
  const [startDay, setStartDay] = useState(s?.startDay ?? today)
  const [every, setEvery] = useState<Every>(s?.every ?? 'month')
  const [interval, setInterval] = useState(String(s?.interval ?? 1))
  const [patterns, setPatterns] = useState<Array<Pattern>>((s?.patterns ?? []) as Array<Pattern>)
  const [weekend, setWeekend] = useState<Weekend | null>(s?.weekend ?? null)
  const [ends, setEnds] = useState<'never' | 'day' | 'after'>(
    s?.endDay ? 'day' : s?.endAfter ? 'after' : 'never',
  )
  const [endDay, setEndDay] = useState(s?.endDay ?? today)
  const [endAfter, setEndAfter] = useState(String(s?.endAfter ?? 12))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const input = {
    kind,
    name,
    cents: parseAmount(amount) ?? 0,
    currency,
    category: cat,
    every,
    interval: Number(interval) || 0,
    startDay,
    patterns: every === 'month' ? patterns : [],
    weekend,
    endDay: ends === 'day' ? endDay : null,
    endAfter: ends === 'after' ? Number(endAfter) || 0 : null,
  }
  const parsed = subscriptionInput.safeParse(input)
  const preview = parsed.success ? upcoming(parsed.data, today, null, 4) : []

  async function save() {
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the schedule')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data)
    setBusy(false)
    if (ok) onClose()
  }

  const day = async (value: string, set: (day: string) => void) => {
    const picked = await pickDay(parseDay(value))
    if (picked) set(isoDay(picked))
  }

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'New recurring'}
      footer={
        <>
          {existing && (
            <Button variant="outline" onPress={() => onDelete(existing)}>
              Stop it
            </Button>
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
      <Segmented<EntryKind>
        value={kind}
        onChange={(k) => {
          setKind(k)
          if (category(cat).key !== cat || !categoryOptions(k).some((o) => o.value === cat)) {
            setCat(k === 'expense' ? 'subscriptions' : 'salary')
          }
        }}
        options={[
          { value: 'expense', label: 'Expense', icon: 'minus' },
          { value: 'income', label: 'Income', icon: 'plus' },
        ]}
      />
      {error && <Text style={{ color: c.destructive }}>{error}</Text>}
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="Netflix, salary…" />
      </Field>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 2 }}>
          <Field label="Amount">
            <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Currency">
            <Select
              title="Currency"
              value={currency}
              options={CURRENCY_OPTIONS}
              onChange={(v) => setCurrency(v as Currency)}
            />
          </Field>
        </View>
      </View>
      <Field label="Category">
        <Select title="Category" value={cat} options={categoryOptions(kind, cat)} onChange={setCat} />
      </Field>
      <Field label="First time">
        <Button variant="outline" icon="calendar" onPress={() => void day(startDay, setStartDay)}>
          {format(parseDay(startDay), 'EEE d MMM yyyy')}
        </Button>
      </Field>
      <Field label="Repeats every">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Input
            style={{ width: 64 }}
            value={interval}
            onChangeText={(t) => setInterval(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
          />
          <View style={{ flex: 1 }}>
            <Select
              title="Every"
              value={every}
              options={EVERY.map((e) => ({ value: e as string, label: EVERY_LABEL[e] }))}
              onChange={(v) => setEvery(v as Every)}
            />
          </View>
        </View>
      </Field>
      {every === 'month' && (
        <Field label="Day of the month">
          <Select
            title="Day of the month"
            value={
              patterns.length === 0
                ? 'start'
                : patterns.length === 1 && patterns[0].type === 'day' && patterns[0].day === -1
                  ? 'last'
                  : patterns.length === 1 && patterns[0].type === 'workday' && patterns[0].nth === -1
                    ? 'lastWork'
                    : patterns.length === 1 && patterns[0].type === 'workday' && patterns[0].nth === 1
                      ? 'firstWork'
                      : 'custom'
            }
            options={[
              { value: 'start', label: `The ${format(parseDay(startDay), 'do')} (like the first time)` },
              { value: 'last', label: 'The last day' },
              { value: 'firstWork', label: 'The first working day' },
              { value: 'lastWork', label: 'The last working day' },
              ...(patterns.length > 1 || (patterns.length === 1 && patterns[0].type === 'weekday')
                ? [{ value: 'custom', label: 'As set on the web' }]
                : []),
            ]}
            onChange={(v) => {
              if (v === 'start') setPatterns([])
              else if (v === 'last') setPatterns([{ type: 'day', day: -1 }])
              else if (v === 'firstWork') setPatterns([{ type: 'workday', nth: 1 }])
              else if (v === 'lastWork') setPatterns([{ type: 'workday', nth: -1 }])
            }}
          />
        </Field>
      )}
      <Field label="On a weekend">
        <Select
          title="On a weekend"
          value={weekend ?? 'keep'}
          options={[
            { value: 'keep', label: 'Keep the day' },
            { value: 'before', label: 'The Friday before' },
            { value: 'after', label: 'The Monday after' },
          ]}
          onChange={(v) => setWeekend(v === 'keep' ? null : (v as Weekend))}
        />
      </Field>
      <Field label="Ends">
        <Segmented<'never' | 'day' | 'after'>
          value={ends}
          onChange={setEnds}
          options={[
            { value: 'never', label: 'Never' },
            { value: 'day', label: 'On a day' },
            { value: 'after', label: 'After' },
          ]}
        />
      </Field>
      {ends === 'day' && (
        <Button variant="outline" icon="calendar" onPress={() => void day(endDay, setEndDay)}>
          {format(parseDay(endDay), 'EEE d MMM yyyy')}
        </Button>
      )}
      {ends === 'after' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Input
            style={{ width: 80 }}
            value={endAfter}
            onChangeText={(t) => setEndAfter(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
          />
          <Text>times</Text>
        </View>
      )}
      {parsed.success && (
        <Text variant="muted">
          {describeSchedule(parsed.data)}
          {preview.length > 0 &&
            `\nNext: ${preview.map((d) => format(parseDay(d), 'EEE d MMM')).join(', ')}`}
        </Text>
      )}
    </Sheet>
  )
}
