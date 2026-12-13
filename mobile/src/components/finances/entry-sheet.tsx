import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { Pressable, Switch, TextInput, View } from 'react-native'

import type { FinanceEntry } from '@/db/schema'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { UNCATEGORIZED } from '@/lib/finances/categories'
import type { EntryKind } from '@/lib/finances/categories'
import { DEFAULT_CURRENCY, formatMoney } from '@/lib/finances/money'
import type { Currency } from '@/lib/finances/money'
import { entryInput } from '@/lib/finances/schemas'
import type { EntryInput } from '@/lib/finances/schemas'
import { isoDay, parseDay } from '@/lib/calendar/layout'
import { CURRENCY_OPTIONS, categoryOptions, tillCents } from '~/components/finances/shared'
import { pickDay } from '~/ui/date'
import { Select, Sheet } from '~/ui/overlays'
import { Button, Field, Input, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

const AUTO_KEY = 'finances:auto'

/**
 * The money pop-up: − / + and a big amount typed like a till, what it was,
 * a category (or Auto-categorize with Jarvis), the currency; editing an
 * entry also changes its day and can delete it.
 */
export function EntrySheet(props: ComponentProps<typeof EntryForm>) {
  return props.open ? <EntryForm {...props} /> : null
}

function EntryForm({
  open,
  entry,
  day,
  canAuto,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  /** Editing this one; null = a new entry. */
  entry: FinanceEntry | null
  /** The day a new entry is saved on. */
  day: string
  /** An API key is set, so Jarvis can pick categories. */
  canAuto: boolean
  onClose: () => void
  onSave: (input: EntryInput, opts: { entry: FinanceEntry | null; auto: boolean }) => Promise<boolean>
  onDelete: (entry: FinanceEntry) => void
}) {
  const { c } = useTheme()
  const [kind, setKind] = useState<EntryKind>((entry?.kind as EntryKind | undefined) ?? 'expense')
  const [digits, setDigits] = useState(entry ? String(entry.cents) : '')
  const [title, setTitle] = useState(entry?.title ?? '')
  const [category, setCategory] = useState<string>(entry?.category ?? UNCATEGORIZED)
  const [currency, setCurrency] = useState<Currency>(
    (entry?.currency as Currency | undefined) ?? DEFAULT_CURRENCY,
  )
  const [entryDay, setEntryDay] = useState(entry?.day ?? day)
  const [auto, setAuto] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void AsyncStorage.getItem(AUTO_KEY).then((v) => setAuto(v === '1'))
  }, [])

  const cents = tillCents(digits)

  async function save() {
    const parsed = entryInput.safeParse({ kind, cents, currency, title, category, day: entryDay })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the amount')
      return
    }
    setBusy(true)
    const ok = await onSave(parsed.data, {
      entry,
      auto: canAuto && auto && !entry && category === UNCATEGORIZED,
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={entry ? 'Edit entry' : kind === 'expense' ? 'Money out' : 'Money in'}
      footer={
        <>
          {entry && <Button variant="outline" icon="trash-2" onPress={() => onDelete(entry)} />}
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityLabel={kind === 'expense' ? 'Expense: switch to income' : 'Income: switch to expense'}
          onPress={() => setKind((k) => (k === 'expense' ? 'income' : 'expense'))}
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: kind === 'expense' ? c.destructive : c.success,
          }}
        >
          <Text style={{ color: '#fff', fontSize: 28, fontWeight: '700' }}>
            {kind === 'expense' ? '−' : '+'}
          </Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 34, fontWeight: '700' }}>{formatMoney(cents, currency)}</Text>
          {/* The real field is hidden behind the big amount: digits only. */}
          <TextInput
            value={digits}
            onChangeText={(t) => setDigits(t.replace(/\D/g, '').replace(/^0+/, '').slice(0, 11))}
            keyboardType="number-pad"
            autoFocus={!entry}
            caretHidden
            style={{ position: 'absolute', inset: 0, opacity: 0.02, color: c.foreground }}
          />
        </View>
        <View style={{ width: 84 }}>
          <Select
            title="Currency"
            value={currency}
            options={CURRENCY_OPTIONS}
            onChange={(v) => setCurrency(v as Currency)}
          />
        </View>
      </View>
      {error && <Text style={{ color: c.destructive }}>{error}</Text>}
      <Field label="What was it">
        <Input value={title} onChangeText={setTitle} placeholder="Lunch, rent…" />
      </Field>
      <Field label="Category">
        <Select
          title="Category"
          value={category}
          options={categoryOptions(kind, entry?.category)}
          onChange={setCategory}
        />
      </Field>
      {canAuto && !entry && category === UNCATEGORIZED && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Switch
            value={auto}
            onValueChange={(v) => {
              setAuto(v)
              void AsyncStorage.setItem(AUTO_KEY, v ? '1' : '0')
            }}
          />
          <Text variant="muted" style={{ flex: 1 }}>
            Auto-categorize with {ASSISTANT_NAME} (after saving, from what it was)
          </Text>
        </View>
      )}
      {entry && (
        <Field label="Day">
          <Button
            variant="outline"
            icon="calendar"
            onPress={async () => {
              const picked = await pickDay(parseDay(entryDay))
              if (picked) setEntryDay(isoDay(picked))
            }}
          >
            {entryDay}
          </Button>
        </Field>
      )}
    </Sheet>
  )
}
