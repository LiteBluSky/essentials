import { format } from 'date-fns'
import { Pressable, View } from 'react-native'

import type { FinanceEntry, FinancePending } from '@/db/schema'
import { category } from '@/lib/finances/categories'
import { formatMoney } from '@/lib/finances/money'
import type { CurrencyTotals, Line } from '@/lib/finances/summary'
import { parseDay } from '@/lib/calendar/layout'
import { Bar, categoryColor } from '~/components/finances/shared'
import { Button, Card, SectionTitle, Separator, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** To accept: recurring charges that fell due, oldest first. */
export function PendingList({
  pending,
  onAccept,
  onSkip,
}: {
  pending: Array<FinancePending>
  onAccept: (p: FinancePending) => void
  onSkip: (p: FinancePending) => void
}) {
  if (pending.length === 0) return null
  return (
    <Card>
      <SectionTitle>To accept</SectionTitle>
      {pending.map((p) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1}>{p.title || category(p.category).label}</Text>
            <Text variant="small">
              {format(parseDay(p.day), 'EEE d MMM')} ·{' '}
              {formatMoney(p.kind === 'expense' ? -p.cents : p.cents, p.currency, { signed: true })}
            </Text>
          </View>
          <Button variant="ghost" size="sm" onPress={() => onSkip(p)}>
            Skip
          </Button>
          <Button size="sm" onPress={() => onAccept(p)}>
            Accept
          </Button>
        </View>
      ))}
    </Card>
  )
}

function Lines({
  title,
  lines,
  total,
  currency,
  budgets,
}: {
  title: string
  lines: Array<Line>
  total: number
  currency: string
  budgets?: Map<string, number>
}) {
  const { c } = useTheme()
  if (lines.length === 0) return null
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{title}</SectionTitle>
      {lines.map((line) => {
        const budget = currency === 'EUR' ? budgets?.get(line.category) : undefined
        const over = budget !== undefined && line.cents > budget
        return (
          <View key={line.category} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={{ flex: 1 }} numberOfLines={1}>
                {category(line.category).label}
              </Text>
              <Text variant="small" style={over ? { color: c.destructive } : undefined}>
                {total > 0 ? `${Math.round((line.cents / total) * 100)}% · ` : ''}
                {formatMoney(line.cents, currency)}
                {budget !== undefined ? ` of ${formatMoney(budget, currency)}` : ''}
              </Text>
            </View>
            <Bar ratio={total > 0 ? line.cents / total : 0} color={categoryColor(line.category)} />
          </View>
        )
      })}
    </View>
  )
}

/** One currency's month: carried over, in, out, left, then spending and
 * income per category (bars instead of the web's donut). */
export function MonthTotals({
  totals,
  budgets,
}: {
  totals: CurrencyTotals
  budgets: Map<string, number>
}) {
  const { c } = useTheme()
  const left = totals.carried + totals.income - totals.spent
  const stat = (label: string, cents: number, color?: string) => (
    <View style={{ flex: 1 }}>
      <Text variant="small">{label}</Text>
      <Text style={{ fontWeight: '700', fontSize: 16, color }}>{formatMoney(cents, totals.currency)}</Text>
    </View>
  )
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {totals.carried !== 0 && stat('Carried over', totals.carried)}
        {stat('In', totals.income, c.success)}
        {stat('Out', totals.spent, c.destructive)}
        {stat('Left', left, left < 0 ? c.destructive : undefined)}
      </View>
      <Lines
        title="Spending"
        lines={totals.expenses}
        total={totals.spent}
        currency={totals.currency}
        budgets={budgets}
      />
      <Lines title="Income" lines={totals.incomes} total={totals.income} currency={totals.currency} />
    </Card>
  )
}

/** The month's entries, latest first; a tap edits. */
export function EntriesList({
  entries,
  onEdit,
}: {
  entries: Array<FinanceEntry>
  onEdit: (entry: FinanceEntry) => void
}) {
  const { c } = useTheme()
  if (entries.length === 0) return null
  return (
    <Card style={{ gap: 0 }}>
      <SectionTitle>Entries</SectionTitle>
      {entries.map((e, i) => (
        <View key={e.id}>
          {i > 0 && <Separator />}
          <Pressable
            onPress={() => onEdit(e)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}
          >
            <View
              style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: categoryColor(e.category) }}
            />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1}>{e.title || category(e.category).label}</Text>
              <Text variant="small">
                {format(parseDay(e.day), 'EEE d MMM')} · {category(e.category).label}
              </Text>
            </View>
            <Text style={{ color: e.kind === 'income' ? c.success : c.foreground }}>
              {formatMoney(e.kind === 'expense' ? -e.cents : e.cents, e.currency, { signed: true })}
            </Text>
          </Pressable>
        </View>
      ))}
    </Card>
  )
}
