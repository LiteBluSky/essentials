import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { SparklesIcon } from 'lucide-react'
import { endOfMonth, format } from 'date-fns'
import { useEffect, useMemo, useState } from 'react'

import { AppFooter } from '@/components/app-footer'
import { AppHeader, HeaderButton, NewItemButton } from '@/components/app-header'
import { MonthSwitcher } from '@/components/month-switcher'
import { AssistantBox } from '@/components/assistant-box'
import { AdviceDialog } from '@/components/finances/advice-dialog'
import { AmountDialog } from '@/components/finances/amount-dialog'
import { BudgetsPanel } from '@/components/finances/budgets-panel'
import { CloseMonth } from '@/components/finances/close-month'
import { EntriesList } from '@/components/finances/entries-list'
import { parseDay } from '@/components/finances/pickers'
import { EntryDialog } from '@/components/finances/entry-dialog'
import { FinancesMenu } from '@/components/finances/finances-menu'
import { MonthReport } from '@/components/finances/month-report'
import { PendingList } from '@/components/finances/pending-list'
import { ShortcutsDialog } from '@/components/finances/shortcuts-dialog'
import { RecurringPanel } from '@/components/finances/recurring-panel'
import { SavingsPanel } from '@/components/finances/savings-panel'
import { GlobalSearch } from '@/components/global-search'
import { useGlobalSearchRequest } from '@/hooks/use-global-search'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/toast'
import type { FinanceEntry } from '@/db/schema'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { APP_NAME } from '@/lib/config'
import { UNCATEGORIZED } from '@/lib/finances/categories'
import { addMonth, monthLabel, monthOf } from '@/lib/finances/money'
import { monthTotals } from '@/lib/finances/summary'
import { assistantEnabledQueryOptions } from '@/server/assistant.functions'
import { databasesQueryOptions } from '@/server/databases.functions'
import {
  categorizeFinanceEntries,
  financesQueryOptions,
} from '@/server/finances.functions'
import { isShortcut, shortcutKey } from '@/lib/shortcuts'
import { ShortcutKey } from '@/components/shortcut-key'

// The Finances app (four tabs: the month, Recurring, Budgets, Savings): type what you spent or got ("12.50 coffee", "+1800
// payroll") and see the month at a glance: in, out, left, and a circle of
// where it went. Recurring expenses and income wait to be accepted when
// they fall due (a phone push at 9:00); past months keep
// only their totals per category. The AI is only used when asked (the
// auto-categorize toggle, "Categorize", Advice).
export const Route = createFileRoute('/finances')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(financesQueryOptions),
      context.queryClient.ensureQueryData(assistantEnabledQueryOptions),
      // The phones' dock shows the database in use on every page.
      context.queryClient.ensureQueryData(databasesQueryOptions),
    ]),
  head: () => ({ meta: [{ title: `Finances · ${APP_NAME}` }] }),
  component: FinancesPage,
})

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

function FinancesPage() {
  const queryClient = useQueryClient()
  const { data } = useSuspenseQuery(financesQueryOptions)
  const { data: aiAvailable } = useSuspenseQuery(assistantEnabledQueryOptions)
  const [month, setMonth] = useState(data.month)

  const [editing, setEditing] = useState<FinanceEntry | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  // The page's tabs: the month, recurring money, budgets, savings goals.
  const [tab, setTab] = useState<FinancesTab>('month')
  const [adviceOpen, setAdviceOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  useGlobalSearchRequest(() => setSearchOpen(true))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  // The amount pop-up: null = closed.
  const [adding, setAdding] = useState<'expense' | 'income' | null>(null)
  const dialogOpen =
    adding !== null ||
    editorOpen ||
    adviceOpen ||
    helpOpen ||
    searchOpen ||
    settingsOpen ||
    closing

  const past = month < data.month
  // While a past month is open, new entries go on its last day.
  const addDay = data.openMonth
    ? format(endOfMonth(parseDay(`${data.openMonth}-01`)), 'yyyy-MM-dd')
    : data.today
  const totals = useMemo(
    () => monthTotals(month, data.entries, data.reports),
    [month, data],
  )
  const entries = useMemo(
    () => data.entries.filter((e) => monthOf(e.day) === month),
    [month, data],
  )
  const budgets = useMemo(
    () => new Map(data.budgets.map((b) => [b.category, b.cents])),
    [data.budgets],
  )
  const uncategorized = entries.filter(
    (e) => e.category === UNCATEGORIZED && e.title.trim(),
  )

  const categorize = useMutation({
    mutationFn: (ids: Array<number>) =>
      categorizeFinanceEntries({
        data: {
          ids,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    onSuccess: async ({ done }) => {
      await queryClient.invalidateQueries(financesQueryOptions)
      toast.add({
        title: done
          ? `${done} categorized`
          : `${ASSISTANT_NAME} couldn't tell what they were`,
        type: done ? 'success' : 'warning',
      })
    },
    onError: (error) =>
      toast.add({
        title: "Couldn't categorize",
        description: error.message,
        type: 'error',
      }),
  })

  // Keys (not while typing or with a dialog open; listed in
  // finances/shortcuts-dialog.tsx).
  useEffect(() => {
    if (dialogOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target)) return
      if (isShortcut(e, 'global.globalSearch')) {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      if (isShortcut(e, 'global.help')) {
        e.preventDefault()
        setHelpOpen(true)
        return
      }
      // Keyed by each shortcut's default key (the keys can be changed).
      const key = shortcutKey(e, ['finances'])
      if (key === null) return
      const actions: Record<string, (() => void) | undefined> = {
        a: () => setAdding('expense'),
        m: () => {
          setTab('month')
          setMonth((m) => addMonth(m, 1))
        },
        M: () => {
          setTab('month')
          setMonth((m) => addMonth(m, -1))
        },
        t: () => {
          setTab('month')
          setMonth(data.month)
        },
        u: () => setTab('recurring'),
        b: () => setTab('budgets'),
        g: () => setTab('savings'),
        r: aiAvailable ? () => setAdviceOpen(true) : undefined,
      }
      const action = Object.hasOwn(actions, key) ? actions[key] : undefined
      if (!action) return
      e.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <AppHeader
        actions={
          <>
            <NewItemButton
              label="Add an expense or income"
              shortcut="finances.add"
              onClick={() => setAdding('expense')}
            />
            {aiAvailable && (
              <HeaderButton
                icon={<SparklesIcon data-icon="inline-start" />}
                label="Advice"
                shortcut="finances.advice"
                onClick={() => setAdviceOpen(true)}
              />
            )}
          </>
        }
        menu={
          <FinancesMenu
            settingsOpen={settingsOpen}
            onSettingsOpenChange={setSettingsOpen}
            uncategorized={aiAvailable ? uncategorized.length : 0}
            onCategorize={() =>
              categorize.mutate(uncategorized.map((e) => e.id))
            }
          />
        }
        onSearch={() => setSearchOpen(true)}
        onHelp={() => setHelpOpen(true)}
      />

      {data.openMonth && (
        <CloseMonth
          month={data.openMonth}
          waiting={
            data.pending.filter((p) => monthOf(p.day) === data.openMonth).length
          }
          onShow={() => data.openMonth && setMonth(data.openMonth)}
          confirming={closing}
          onConfirmingChange={setClosing}
        />
      )}

      {data.pending.length > 0 && (
        <PendingList pending={data.pending} today={data.today} />
      )}

      <Tabs
        value={tab}
        onValueChange={(value: FinancesTab) => setTab(value)}
        className="gap-4"
      >
        <TabsList className="w-full">
          <TabsTrigger value="month">Month</TabsTrigger>
          <TabsTrigger value="recurring">
            Recurring
            <ShortcutKey id="finances.recurring" className="max-lg:hidden" />
          </TabsTrigger>
          <TabsTrigger value="budgets">
            Budgets
            <ShortcutKey id="finances.budgets" className="max-lg:hidden" />
          </TabsTrigger>
          <TabsTrigger value="savings">
            Savings
            <ShortcutKey id="finances.savings" className="max-lg:hidden" />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="month" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <MonthSwitcher
              label={monthLabel(month)}
              onPrev={() => setMonth((m) => addMonth(m, -1))}
              onNext={() => setMonth((m) => addMonth(m, 1))}
              onToday={() => setMonth(data.month)}
              todayLabel="This month"
              todayDisabled={month === data.month}
              keys={{
                prev: 'finances.prevMonth',
                next: 'finances.nextMonth',
                today: 'finances.thisMonth',
              }}
            />
          </div>

          {totals.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>Nothing in {monthLabel(month)}</EmptyTitle>
                <EmptyDescription>
                  {past && month !== data.openMonth
                    ? 'Nothing was recorded that month.'
                    : 'Add what you spend, or what comes in.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <MonthReport totals={totals} budgets={budgets} />
          )}

          {past && entries.length === 0
            ? totals.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Past months keep only their totals per category.
                </p>
              )
            : entries.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h2 className="text-sm font-medium text-muted-foreground">
                    Entries
                  </h2>
                  <EntriesList
                    entries={entries}
                    onOpen={(entry) => {
                      setEditing(entry)
                      setEditorOpen(true)
                    }}
                  />
                </section>
              )}
        </TabsContent>
        <TabsContent value="recurring">
          <RecurringPanel
            subscriptions={data.subscriptions}
            today={data.today}
          />
        </TabsContent>
        <TabsContent value="budgets">
          <BudgetsPanel
            budgets={data.budgets}
            entries={data.entries}
            month={data.month}
            today={data.today}
          />
        </TabsContent>
        <TabsContent value="savings">
          <SavingsPanel savings={data.savings} />
        </TabsContent>
      </Tabs>

      <AmountDialog
        open={adding !== null}
        onOpenChange={(open) => !open && setAdding(null)}
        kind={adding ?? 'expense'}
        today={addDay}
      />
      <EntryDialog
        entry={editing}
        open={editorOpen}
        onOpenChange={setEditorOpen}
      />
      <AdviceDialog
        open={adviceOpen}
        onOpenChange={setAdviceOpen}
        month={month}
      />
      <AssistantBox enabled={!dialogOpen} phonesOnly />
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <AppFooter />
    </main>
  )
}

type FinancesTab = 'month' | 'recurring' | 'budgets' | 'savings'
