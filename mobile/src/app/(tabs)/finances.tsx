/**
 * Finances (the web app's /finances): Add (the money pop-up), To accept,
 * closing a past month, and the Month / Recurring / Budgets / Savings tabs;
 * Advice with an API key.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { endOfMonth, format } from 'date-fns'
import { useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'

import type { FinanceEntry } from '@/db/schema'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { parseDay } from '@/lib/calendar/layout'
import { UNCATEGORIZED } from '@/lib/finances/categories'
import { addMonth, formatMoney, monthLabel, monthOf } from '@/lib/finances/money'
import type { EntryInput } from '@/lib/finances/schemas'
import { monthTotals } from '@/lib/finances/summary'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import {
  acceptPendingCharge,
  categorizeFinanceEntries,
  closeFinanceMonth,
  createFinanceEntry,
  createSaving,
  createSubscription,
  deleteFinanceEntry,
  deleteSaving,
  deleteSubscription,
  financesQueryOptions,
  moveSavingMoney,
  saveBudget,
  skipPendingCharge,
  updateFinanceEntry,
  updateSaving,
  updateSubscription,
} from '@/server/finances.functions'
import { AppScreen, useHeaderActions } from '~/components/app-screen'
import { AdviceSheet } from '~/components/finances/advice-sheet'
import { BudgetsPanel } from '~/components/finances/budgets-panel'
import { EntrySheet } from '~/components/finances/entry-sheet'
import { EntriesList, MonthTotals, PendingList } from '~/components/finances/month-view'
import { RecurringPanel } from '~/components/finances/recurring-panel'
import { SavingsPanel } from '~/components/finances/savings-panel'
import { useConnected } from '~/components/needs-database'
import { confirmDelete } from '~/components/tree'
import { useAction } from '~/lib/use-action'
import { useToast } from '~/ui/overlays'
import { Button, Card, Empty, Segmented, Spinner, Text } from '~/ui/primitives'

const KEY = ['finances', 'data']
type Tab = 'month' | 'recurring' | 'budgets' | 'savings'

export default function FinancesScreen() {
  return (
    <AppScreen>
      <Finances />
    </AppScreen>
  )
}

function useRun<A extends Array<unknown>, R>(fn: (...args: A) => Promise<R>, failure: string) {
  return useAction(fn, { invalidate: [KEY], failure })
}

function Finances() {
  const connected = useConnected()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ ...financesQueryOptions, enabled: connected })
  const enabled = useQuery({ ...assistantEnabledQueryOptions, enabled: connected })
  const canAi = enabled.data === true
  const [tab, setTab] = useState<Tab>('month')
  const [month, setMonth] = useState<string | null>(null)
  const [entrySheet, setEntrySheet] = useState<{ entry: FinanceEntry | null } | null>(null)
  const [adviceOpen, setAdviceOpen] = useState(false)
  const data = query.data
  const shownMonth = month ?? data?.month ?? format(new Date(), 'yyyy-MM')

  const totals = useMemo(
    () => (data ? monthTotals(shownMonth, data.entries, data.reports) : []),
    [data, shownMonth],
  )
  const entries = useMemo(
    () => (data ? data.entries.filter((e) => monthOf(e.day) === shownMonth) : []),
    [data, shownMonth],
  )
  const budgets = useMemo(
    () => new Map((data?.budgets ?? []).map((b) => [b.category, b.cents])),
    [data],
  )
  const addDay = data?.openMonth
    ? format(endOfMonth(parseDay(`${data.openMonth}-01`)), 'yyyy-MM-dd')
    : (data?.today ?? '')

  const saveEntry = useRun(
    async (
      input: EntryInput,
      { entry, auto }: { entry: FinanceEntry | null; auto: boolean },
    ) => {
      if (entry) {
        await updateFinanceEntry({ data: { ...input, id: entry.id } })
      } else {
        const row = await createFinanceEntry({ data: { ...input, autoCategorize: auto } })
        if (auto && input.title.trim()) {
          void categorizeFinanceEntries({ data: { ids: [row.id] } })
            .then(() => queryClient.invalidateQueries({ queryKey: KEY }))
            .catch(() => undefined)
        }
        toast({
          title: `${input.kind === 'expense' ? 'Spent' : 'Got'} ${formatMoney(input.cents, input.currency)}`,
          type: 'success',
        })
      }
      return true
    },
    "Couldn't save it",
  )
  const removeEntry = useRun((id: number) => deleteFinanceEntry({ data: { id } }), "Couldn't delete it")
  const accept = useRun((id: number) => acceptPendingCharge({ data: { id } }), "Couldn't accept it")
  const skip = useRun((id: number) => skipPendingCharge({ data: { id } }), "Couldn't skip it")
  const close = useRun(() => closeFinanceMonth(), "Couldn't close the month")
  const categorize = useRun(async (ids: Array<number>) => {
    const { done } = await categorizeFinanceEntries({ data: { ids } })
    toast({ title: `Categorized ${done}`, type: 'success' })
  }, "Couldn't categorize")
  const budget = useRun(
    (category: string, cents: number | null) =>
      saveBudget({ data: { category: category as never, cents } }),
    "Couldn't save the budget",
  )
  const saveSub = useRun(
    async (
      input: Parameters<typeof createSubscription>[0]['data'],
      sub: { id: number } | null,
    ) => {
      if (sub) await updateSubscription({ data: { ...input, id: sub.id } })
      else await createSubscription({ data: input })
      return true
    },
    "Couldn't save it",
  )
  const removeSub = useRun((id: number) => deleteSubscription({ data: { id } }), "Couldn't stop it")
  const saveSaving = useRun(
    async (input: Parameters<typeof createSaving>[0]['data'], saving: { id: number } | null) => {
      if (saving) await updateSaving({ data: { ...input, id: saving.id } })
      else await createSaving({ data: input })
      return true
    },
    "Couldn't save the account",
  )
  const moveMoney = useRun(async (input: Parameters<typeof moveSavingMoney>[0]['data']) => {
    await moveSavingMoney({ data: input })
    return true
  }, "Couldn't move the money")
  const removeSaving = useRun((id: number) => deleteSaving({ data: { id } }), "Couldn't delete it")

  useHeaderActions([
    ...(canAi ? [{ icon: 'zap' as const, label: 'Advice', onPress: () => setAdviceOpen(true) }] : []),
    { icon: 'plus', label: 'Add money in or out', onPress: () => setEntrySheet({ entry: null }) },
  ])

  if (!data) {
    return query.error ? (
      <Empty icon="alert-circle" title="Couldn't load" description={query.error.message} />
    ) : (
      <View style={{ paddingTop: 40 }}>
        <Spinner />
      </View>
    )
  }

  const uncategorized = entries.filter((e) => e.category === UNCATEGORIZED && e.title.trim())
  const openMonthPending = data.openMonth
    ? data.pending.filter((p) => monthOf(p.day) === data.openMonth).length
    : 0

  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 32 }}>
        {data.openMonth && (
          <Card>
            <Text>
              {monthLabel(data.openMonth)} is over. Close it to fold its entries into its totals;
              until then new entries go on its last day.
            </Text>
            <Button
              variant="outline"
              disabled={openMonthPending > 0}
              onPress={() =>
                confirmDelete(
                  `Close ${monthLabel(data.openMonth!)}?`,
                  'Its entries are folded into its totals and deleted.',
                  async () => {
                    await close.run()
                  },
                )
              }
            >
              {openMonthPending > 0
                ? `Accept or skip its ${openMonthPending} charge${openMonthPending === 1 ? '' : 's'} first`
                : `Close ${monthLabel(data.openMonth)}`}
            </Button>
          </Card>
        )}
        <PendingList
          pending={data.pending}
          onAccept={(p) => void accept.run(p.id)}
          onSkip={(p) => void skip.run(p.id)}
        />
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'recurring', label: 'Recurring' },
            { value: 'budgets', label: 'Budgets' },
            { value: 'savings', label: 'Savings' },
          ]}
        />
        {tab === 'month' && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="title" style={{ flex: 1 }}>
                {monthLabel(shownMonth)}
              </Text>
              <Button
                variant="ghost"
                size="icon"
                icon="chevron-left"
                accessibilityLabel="Previous month"
                onPress={() => setMonth(addMonth(shownMonth, -1))}
              />
              <Button variant="outline" size="sm" onPress={() => setMonth(null)}>
                This month
              </Button>
              <Button
                variant="ghost"
                size="icon"
                icon="chevron-right"
                accessibilityLabel="Next month"
                onPress={() => setMonth(addMonth(shownMonth, 1))}
              />
            </View>
            {totals.length === 0 && (
              <Empty icon="dollar-sign" title="Nothing this month" description="Tap + to add money in or out." />
            )}
            {totals.map((t) => (
              <MonthTotals key={t.currency} totals={t} budgets={budgets} />
            ))}
            {canAi && uncategorized.length > 0 && (
              <Button
                variant="outline"
                icon="zap"
                loading={categorize.pending}
                onPress={() => void categorize.run(uncategorized.map((e) => e.id))}
              >
                {`Categorize ${uncategorized.length} with ${ASSISTANT_NAME}`}
              </Button>
            )}
            <EntriesList entries={entries} onEdit={(entry) => setEntrySheet({ entry })} />
          </>
        )}
        {tab === 'recurring' && (
          <RecurringPanel
            subscriptions={data.subscriptions}
            today={data.today}
            onSave={async (input, sub) => (await saveSub.run(input, sub)) === true}
            onDelete={(sub) =>
              confirmDelete(`Stop ${sub.name}?`, 'Its entries stay; what still waits is dropped.', async () => {
                await removeSub.run(sub.id)
              })
            }
          />
        )}
        {tab === 'budgets' && (
          <BudgetsPanel
            budgets={data.budgets}
            entries={data.entries}
            month={data.month}
            today={data.today}
            onSave={(category, cents) => void budget.run(category, cents)}
          />
        )}
        {tab === 'savings' && (
          <SavingsPanel
            savings={data.savings}
            onMove={async (input) => (await moveMoney.run(input)) === true}
            onSave={async (input, saving) => (await saveSaving.run(input, saving)) === true}
            onDelete={(saving) =>
              confirmDelete(`Delete ${saving.name}?`, 'What’s in it stays spent.', async () => {
                await removeSaving.run(saving.id)
              })
            }
          />
        )}
      </ScrollView>
      <EntrySheet
        open={entrySheet !== null}
        entry={entrySheet?.entry ?? null}
        day={addDay}
        canAuto={canAi}
        onClose={() => setEntrySheet(null)}
        onSave={async (input, opts) => (await saveEntry.run(input, opts)) === true}
        onDelete={(entry) =>
          confirmDelete('Delete this entry?', formatMoney(entry.cents, entry.currency), async () => {
            await removeEntry.run(entry.id)
            setEntrySheet(null)
          })
        }
      />
      <AdviceSheet open={adviceOpen} month={shownMonth} onClose={() => setAdviceOpen(false)} />
    </>
  )
}
