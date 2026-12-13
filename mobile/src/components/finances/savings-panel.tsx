import { useState } from 'react'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

import type { FinanceSaving } from '@/db/schema'
import { DEFAULT_CURRENCY, centsToInput, formatMoney, parseAmount } from '@/lib/finances/money'
import type { Currency } from '@/lib/finances/money'
import { savingInput } from '@/lib/finances/schemas'
import type { MoveSavingInput, SavingInput } from '@/lib/finances/schemas'
import { Bar, CURRENCY_OPTIONS } from '~/components/finances/shared'
import { Select, Sheet } from '~/ui/overlays'
import { Button, Card, Empty, Field, Input, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** Savings accounts: what's in each (towards a goal, if any), Put in /
 * Take out, and the form to add or edit one. */
export function SavingsPanel({
  savings,
  onMove,
  onSave,
  onDelete,
}: {
  savings: Array<FinanceSaving>
  onMove: (input: MoveSavingInput) => Promise<boolean>
  onSave: (input: SavingInput, saving: FinanceSaving | null) => Promise<boolean>
  onDelete: (saving: FinanceSaving) => void
}) {
  const [editing, setEditing] = useState<FinanceSaving | 'new' | null>(null)
  const totals = new Map<string, number>()
  for (const s of savings) totals.set(s.currency, (totals.get(s.currency) ?? 0) + s.savedCents)
  return (
    <View style={{ gap: 12 }}>
      {savings.length > 0 && (
        <Card>
          <Text variant="small">In savings</Text>
          <Text style={{ fontSize: 22, fontWeight: '700' }}>
            {[...totals].map(([cur, cents]) => formatMoney(cents, cur)).join(' · ')}
          </Text>
        </Card>
      )}
      {savings.length === 0 && (
        <Empty
          icon="archive"
          title="No savings accounts"
          description="Keep money apart from the wallet: an emergency fund, holidays, a new car."
        />
      )}
      {savings.map((s) => (
        <SavingCard
          key={s.id}
          saving={s}
          onMove={onMove}
          onEdit={() => setEditing(s)}
          onDelete={() => onDelete(s)}
        />
      ))}
      <Button variant="outline" icon="plus" onPress={() => setEditing('new')}>
        New savings account
      </Button>
      <SavingSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onSave={(input) => onSave(input, editing === 'new' ? null : editing)}
      />
    </View>
  )
}

function SavingCard({
  saving,
  onMove,
  onEdit,
  onDelete,
}: {
  saving: FinanceSaving
  onMove: (input: MoveSavingInput) => Promise<boolean>
  onEdit: () => void
  onDelete: () => void
}) {
  const { c } = useTheme()
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const goal = saving.cents
  const reached = goal !== null && saving.savedCents >= goal
  const cents = parseAmount(amount)

  async function move(direction: 'in' | 'out') {
    if (cents === null) return
    setBusy(true)
    if (await onMove({ id: saving.id, cents, direction })) setAmount('')
    setBusy(false)
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>
          {saving.name}
        </Text>
        <Button variant="ghost" size="icon" icon="edit-2" accessibilityLabel="Edit" onPress={onEdit} />
        <Button
          variant="ghost"
          size="icon"
          icon={reached ? 'shopping-bag' : 'trash-2'}
          accessibilityLabel={reached ? 'Bought it' : 'Delete'}
          onPress={onDelete}
        />
      </View>
      {goal !== null ? (
        <>
          <Bar ratio={goal > 0 ? saving.savedCents / goal : 0} color={reached ? c.success : c.primary} />
          <Text variant="muted">
            {formatMoney(saving.savedCents, saving.currency)} of {formatMoney(goal, saving.currency)} ·{' '}
            {Math.floor((saving.savedCents / goal) * 100)}%
            {!reached && ` · ${formatMoney(goal - saving.savedCents, saving.currency)} to go`}
          </Text>
        </>
      ) : (
        <Text style={{ fontSize: 18, fontWeight: '600' }}>
          {formatMoney(saving.savedCents, saving.currency)}
        </Text>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input
          style={{ flex: 1 }}
          value={amount}
          onChangeText={setAmount}
          placeholder="Amount"
          keyboardType="decimal-pad"
          onSubmitEditing={() => void move('in')}
        />
        <Button size="sm" disabled={cents === null || busy} onPress={() => void move('in')}>
          Put in
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={cents === null || busy || cents > saving.savedCents}
          onPress={() => void move('out')}
        >
          Take out
        </Button>
      </View>
    </Card>
  )
}

function SavingSheet(props: ComponentProps<typeof SavingForm>) {
  return props.editing ? <SavingForm {...props} /> : null
}

function SavingForm({
  editing,
  onClose,
  onSave,
}: {
  editing: FinanceSaving | 'new' | null
  onClose: () => void
  onSave: (input: SavingInput) => Promise<boolean>
}) {
  const existing = editing !== 'new' ? editing : null
  const [name, setName] = useState(existing?.name ?? '')
  const [goal, setGoal] = useState(existing?.cents != null ? centsToInput(existing.cents) : '')
  const [saved, setSaved] = useState(existing ? centsToInput(existing.savedCents) : '')
  const [currency, setCurrency] = useState<Currency>(
    (existing?.currency as Currency | undefined) ?? DEFAULT_CURRENCY,
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    const parsed = savingInput.safeParse({
      name,
      cents: goal.trim() ? parseAmount(goal) : null,
      currency,
      savedCents: saved.trim() ? (parseAmount(saved) ?? -1) : 0,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the account')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'New savings account'}
      footer={
        <>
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
        <Input value={name} onChangeText={setName} placeholder="Emergency fund" autoFocus={!existing} />
      </Field>
      <Field label="Goal" hint="Optional: a price to reach.">
        <Input value={goal} onChangeText={setGoal} keyboardType="decimal-pad" placeholder="None" />
      </Field>
      <Field label="Currency">
        <Select
          title="Currency"
          value={currency}
          options={CURRENCY_OPTIONS}
          onChange={(v) => setCurrency(v as Currency)}
        />
      </Field>
      <Field
        label={existing ? 'In it now' : 'Already in it'}
        hint="A correction: it doesn't count as money in or out."
      >
        <Input value={saved} onChangeText={setSaved} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>
    </Sheet>
  )
}

