import { useState } from 'react'
import { View } from 'react-native'

import type { FinanceEntry } from '@/db/schema'
import { BUDGET_WARN, budgetLines } from '@/lib/finances/budgets'
import { BUDGET_CATEGORIES } from '@/lib/finances/categories'
import { centsToInput, formatMoney, parseAmount } from '@/lib/finances/money'
import { Bar, categoryColor } from '~/components/finances/shared'
import { Card, Input, SectionTitle, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** This month against each budget, then the budgets (euros, per expense
 * category; empty = none), saved when a field is left. */
export function BudgetsPanel({
  budgets,
  entries,
  month,
  today,
  onSave,
}: {
  budgets: Array<{ category: string; cents: number }>
  entries: Array<FinanceEntry>
  month: string
  today: string
  onSave: (category: string, cents: number | null) => void
}) {
  const { c } = useTheme()
  const lines = budgetLines(budgets, entries, month, today)
  const total = lines.reduce((sum, l) => sum + l.budget, 0)
  const spent = lines.reduce((sum, l) => sum + l.spent, 0)
  return (
    <View style={{ gap: 12 }}>
      {lines.length > 0 && (
        <Card>
          <SectionTitle>This month</SectionTitle>
          {lines.map((line) => {
            const color =
              line.ratio > 1 ? c.destructive : line.ratio >= BUDGET_WARN ? c.warning : categoryColor(line.category)
            return (
              <View key={line.category} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row' }}>
                  <Text style={{ flex: 1 }}>{line.label}</Text>
                  <Text variant="small" style={line.ratio > 1 ? { color: c.destructive } : undefined}>
                    {formatMoney(line.spent)} of {formatMoney(line.budget)}
                  </Text>
                </View>
                <Bar ratio={line.ratio} color={color} />
                <Text variant="small">
                  {line.left >= 0 ? `${formatMoney(line.left)} left` : `${formatMoney(-line.left)} over`}
                  {line.projected !== null && (
                    <Text
                      variant="small"
                      style={line.projected > line.budget ? { color: c.warning } : undefined}
                    >
                      {` · on pace for ${formatMoney(line.projected)}`}
                    </Text>
                  )}
                </Text>
              </View>
            )
          })}
          <Text variant="muted">
            Total: {formatMoney(spent)} of {formatMoney(total)}
          </Text>
        </Card>
      )}
      <Card>
        <SectionTitle>Monthly budgets (€)</SectionTitle>
        {BUDGET_CATEGORIES.map((cat) => (
          <BudgetField
            key={`${cat.key}-${budgets.find((b) => b.category === cat.key)?.cents ?? ''}`}
            label={cat.label}
            cents={budgets.find((b) => b.category === cat.key)?.cents ?? null}
            onSave={(cents) => onSave(cat.key, cents)}
          />
        ))}
      </Card>
    </View>
  )
}

function BudgetField({
  label,
  cents,
  onSave,
}: {
  label: string
  cents: number | null
  onSave: (cents: number | null) => void
}) {
  const [text, setText] = useState(cents === null ? '' : centsToInput(cents))
  const commit = () => {
    const next = text.trim() ? parseAmount(text) : null
    if (text.trim() && next === null) return
    if (next !== cents) onSave(next)
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Input
        style={{ width: 110, textAlign: 'right' }}
        value={text}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        placeholder="None"
        keyboardType="decimal-pad"
      />
    </View>
  )
}
