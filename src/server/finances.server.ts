import { endOfMonth, format } from 'date-fns'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { db } from '@/db'
import {
  financeBudgets,
  financeCategories,
  financeEntries,
  financeMonths,
  financePending,
  financeSavings,
  financeSubscriptions,
} from '@/db/schema'
import {
  CATEGORIES,
  FROM_SAVINGS,
  TO_SAVINGS,
  UNCATEGORIZED,
  budgetCategories,
  categoriesFor,
  category,
  customCategories,
  customKey,
  fitsKind,
} from '@/lib/finances/categories'
import type { CustomCategory, EntryKind } from '@/lib/finances/categories'
import {
  formatMoney,
  monthLabel,
  monthOf,
  addMonth,
} from '@/lib/finances/money'
import type {
  CategoryInput,
  EntryInput,
  MoveSavingInput,
  SavingInput,
  SubscriptionInput,
} from '@/lib/finances/schemas'
import { monthTotals } from '@/lib/finances/summary'
import { describeSchedule, monthlyAmount } from '@/lib/finances/schedule'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { listPending, queueDue } from './finances-due.server'
import { assertCanAdd, openMonth } from './finances-months.server'
import {
  CALENDAR_CATEGORY_RULE,
  calendarOnDays,
} from './finances-calendar.server'
import { logRequest } from './assistant-log.server'
import { saveTurn } from './chat.server'
import { CancelledError } from './cancel.server'
import { callModel, llmConfig } from './llm.server'
import { WEB_SEARCH_PROMPT } from './prompts.server'

// Server-only: the Finances app. Only import from *.functions.ts (and the
// assistant's tools). "Today" is the server's local day (like the strip
// reminders; Docker: set TZ). Whenever the data loads, recurring expenses
// and income due by today are queued to be accepted (finances-due.server.ts).
// Past months are closed by the user (finances-months.server.ts).

export function today() {
  return format(new Date(), 'yyyy-MM-dd')
}

/** Queues what's due, then loads everything: the entries (this month's,
 * later ones and any past month not closed yet), every closed month's
 * report, the subscriptions, the charges waiting to be accepted, the
 * budgets and the past month to close (`openMonth`, null if none). */
export async function loadFinances() {
  const day = today()
  const month = monthOf(day)
  await queueDue(day)
  const [
    entries,
    reports,
    subscriptions,
    pending,
    budgets,
    savings,
    categories,
  ] = await Promise.all([
    db
      .select()
      .from(financeEntries)
      .orderBy(desc(financeEntries.day), desc(financeEntries.id)),
    db
      .select()
      .from(financeMonths)
      .orderBy(desc(financeMonths.month), desc(financeMonths.cents)),
    db
      .select()
      .from(financeSubscriptions)
      .orderBy(
        asc(sql`${financeSubscriptions.name} collate nocase`),
        asc(financeSubscriptions.id),
      ),
    listPending(),
    db.select().from(financeBudgets),
    db.select().from(financeSavings).orderBy(asc(financeSavings.id)),
    db.select().from(financeCategories).orderBy(asc(financeCategories.id)),
  ])
  return {
    today: day,
    month,
    entries,
    reports,
    subscriptions,
    pending,
    budgets,
    savings,
    categories,
    openMonth: await openMonth(),
  }
}

// ---- Categories of the user's own -------------------------------------------

/** The user's own categories. */
export async function listCustomCategories(): Promise<Array<CustomCategory>> {
  return customCategories(
    await db
      .select()
      .from(financeCategories)
      .orderBy(asc(financeCategories.id)),
  )
}

/** `key` if an entry of this kind can have it (a custom one that's gone, or
 * one of the other kind, can't), else uncategorized. */
async function knownCategory(kind: EntryKind, key: string) {
  if (fitsKind(kind, key)) return key
  return fitsKind(kind, key, await listCustomCategories()) ? key : UNCATEGORIZED
}

/** Makes a category, unless one of that kind already has the name (any
 * case, built-in or not): then that one is returned (`created` false). */
export async function insertCategory(input: CategoryInput) {
  const custom = await listCustomCategories()
  const same = categoriesFor(input.kind, custom).find(
    (c) => c.label.toLowerCase() === input.name.toLowerCase(),
  )
  if (same)
    return { key: same.key, label: same.label, id: null, created: false }
  const [row] = await db
    .insert(financeCategories)
    .values(input)
    .returning({ id: financeCategories.id })
  return {
    key: customKey(row.id),
    label: input.name,
    id: row.id,
    created: true,
  }
}

export async function renameCategory(id: number, name: string) {
  await db
    .update(financeCategories)
    .set({ name })
    .where(eq(financeCategories.id, id))
}

/** Deletes a category of the user's own: what used it (entries, recurring,
 * charges waiting, closed months' totals) becomes uncategorized and its
 * budget goes. */
export async function removeCategory(id: number) {
  const key = customKey(id)
  await db.transaction(async (tx) => {
    await tx.delete(financeCategories).where(eq(financeCategories.id, id))
    await tx
      .update(financeEntries)
      .set({ category: UNCATEGORIZED })
      .where(eq(financeEntries.category, key))
    await tx
      .update(financeSubscriptions)
      .set({ category: UNCATEGORIZED })
      .where(eq(financeSubscriptions.category, key))
    await tx
      .update(financePending)
      .set({ category: UNCATEGORIZED })
      .where(eq(financePending.category, key))
    await tx.delete(financeBudgets).where(eq(financeBudgets.category, key))
    // Closed months: added into their uncategorized line.
    const reports = await tx
      .select()
      .from(financeMonths)
      .where(eq(financeMonths.category, key))
    for (const r of reports) {
      await tx
        .insert(financeMonths)
        .values({ ...r, category: UNCATEGORIZED })
        .onConflictDoUpdate({
          target: [
            financeMonths.month,
            financeMonths.kind,
            financeMonths.category,
            financeMonths.currency,
          ],
          set: {
            cents: sql`${financeMonths.cents} + ${r.cents}`,
            count: sql`${financeMonths.count} + ${r.count}`,
          },
        })
    }
    await tx.delete(financeMonths).where(eq(financeMonths.category, key))
  })
}

// ---- Entries ------------------------------------------------------------------

export async function insertEntry(input: EntryInput) {
  await assertCanAdd(input.day)
  const [row] = await db
    .insert(financeEntries)
    .values({
      ...input,
      category: await knownCategory(input.kind, input.category),
    })
    .returning({ id: financeEntries.id })
  return row
}

/** Edits an entry; one that moved money into / out of a savings account
 * moves the account's balance by the difference. */
export async function editEntry(id: number, entry: EntryInput) {
  await assertCanAdd(entry.day)
  const input = {
    ...entry,
    category: await knownCategory(entry.kind, entry.category),
  }
  await db.transaction(async (tx) => {
    const before = (
      await tx.select().from(financeEntries).where(eq(financeEntries.id, id))
    ).at(0)
    await tx.update(financeEntries).set(input).where(eq(financeEntries.id, id))
    if (before?.savingId != null) {
      await shiftSaving(tx, before.savingId, before, input)
    }
  })
}

/** Deletes an entry; one that moved money into / out of a savings account
 * moves it back. */
export async function removeEntry(id: number) {
  await db.transaction(async (tx) => {
    const before = (
      await tx.select().from(financeEntries).where(eq(financeEntries.id, id))
    ).at(0)
    await tx.delete(financeEntries).where(eq(financeEntries.id, id))
    if (before?.savingId != null) {
      await shiftSaving(tx, before.savingId, before, null)
    }
  })
}

export async function insertSubscription(input: SubscriptionInput) {
  const [row] = await db
    .insert(financeSubscriptions)
    .values({
      ...input,
      category: await knownCategory(input.kind, input.category),
    })
    .returning({ id: financeSubscriptions.id })
  return row
}

/** Changing the schedule re-plans what's still to come (what was already
 * added stays). Switching expense ⇄ income also fixes the entries it
 * already added this month (past months only keep totals). */
export async function editSubscription(
  id: number,
  subscription: SubscriptionInput,
) {
  const input = {
    ...subscription,
    category: await knownCategory(subscription.kind, subscription.category),
  }
  await db.transaction(async (tx) => {
    const before = (
      await tx
        .select({ kind: financeSubscriptions.kind })
        .from(financeSubscriptions)
        .where(eq(financeSubscriptions.id, id))
    ).at(0)
    await tx
      .update(financeSubscriptions)
      .set(input)
      .where(eq(financeSubscriptions.id, id))
    if (before && before.kind !== input.kind) {
      await tx
        .update(financeEntries)
        .set({ kind: input.kind, category: input.category })
        .where(eq(financeEntries.subscriptionId, id))
      await tx
        .update(financePending)
        .set({ kind: input.kind, category: input.category })
        .where(eq(financePending.subscriptionId, id))
    }
  })
}

/** Stops it; what was accepted stays, what still waits is dropped. */
export async function removeSubscription(id: number) {
  await db.transaction(async (tx) => {
    await tx.delete(financeSubscriptions).where(eq(financeSubscriptions.id, id))
    await tx.delete(financePending).where(eq(financePending.subscriptionId, id))
  })
}

export async function setBudget(categoryKey: string, cents: number | null) {
  const custom = await listCustomCategories()
  if (!budgetCategories(custom).some((c) => c.key === categoryKey)) {
    throw new Error('Budgets are for expense categories')
  }
  if (cents === null) {
    await db
      .delete(financeBudgets)
      .where(eq(financeBudgets.category, categoryKey))
    return
  }
  await db
    .insert(financeBudgets)
    .values({ category: categoryKey, cents })
    // A new amount re-arms its alerts.
    .onConflictDoUpdate({
      target: financeBudgets.category,
      set: { cents, alertedMonth: null, alertedLevel: null },
    })
}

// ---- Savings accounts ------------------------------------------------------
// Money kept apart from the wallet. Putting money in is an expense (an
// entry in `TO_SAVINGS`, linked by `savingId`), taking it out is income
// (`FROM_SAVINGS`), so it counts in the month like any other money. The
// balance (`savedCents`) is kept on the account (closed months drop their
// entries); editing or deleting a linked entry moves it to match. The
// balance typed in the form (a new account's starting amount, a
// correction) isn't taken from the wallet.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Moved = { kind: 'expense' | 'income'; cents: number; currency: string }

/** What an entry did to its account's balance: in = +, out = −; nothing
 * when it's in another currency than the account. */
function effect(entry: Moved | null, currency: string) {
  if (!entry || entry.currency !== currency) return 0
  return entry.kind === 'expense' ? entry.cents : -entry.cents
}

/** Moves an account's balance from what `before` did to what `after` does
 * (null = the entry is gone). Never below zero; a deleted account is left
 * alone. */
async function shiftSaving(
  tx: Tx,
  savingId: number,
  before: Moved | null,
  after: Moved | null,
) {
  const saving = (
    await tx
      .select()
      .from(financeSavings)
      .where(eq(financeSavings.id, savingId))
  ).at(0)
  if (!saving) return
  const delta = effect(after, saving.currency) - effect(before, saving.currency)
  if (delta === 0) return
  await tx
    .update(financeSavings)
    .set({ savedCents: Math.max(0, saving.savedCents + delta) })
    .where(eq(financeSavings.id, savingId))
}

export async function insertSaving(input: SavingInput) {
  const [row] = await db
    .insert(financeSavings)
    .values(input)
    .returning({ id: financeSavings.id })
  return row
}

export async function editSaving(id: number, input: SavingInput) {
  await db.update(financeSavings).set(input).where(eq(financeSavings.id, id))
}

/** The day money moved now is counted on: today, or the last day of the
 * past month still open (nothing goes into this month until it's closed). */
export async function moveDay() {
  const open = await openMonth()
  if (!open) return today()
  return format(endOfMonth(new Date(`${open}-01T12:00:00`)), 'yyyy-MM-dd')
}

/** Puts money into an account (an expense from the wallet) or takes it
 * out (income back into it), on `day` (default `moveDay()`). Returns the
 * account as it is now and the entry made. */
export async function moveSaving(input: MoveSavingInput, day?: string) {
  const on = day ?? (await moveDay())
  await assertCanAdd(on)
  return db.transaction(async (tx) => {
    const saving = (
      await tx
        .select()
        .from(financeSavings)
        .where(eq(financeSavings.id, input.id))
    ).at(0)
    if (!saving) throw new Error('That savings account is gone')
    const into = input.direction === 'in'
    if (!into && input.cents > saving.savedCents) {
      throw new Error(
        `There's only ${formatMoney(saving.savedCents, saving.currency)} in ${saving.name}`,
      )
    }
    const [entry] = await tx
      .insert(financeEntries)
      .values({
        kind: into ? 'expense' : 'income',
        cents: input.cents,
        currency: saving.currency,
        title: saving.name,
        category: into ? TO_SAVINGS : FROM_SAVINGS,
        day: on,
        savingId: saving.id,
      })
      .returning({ id: financeEntries.id })
    const [row] = await tx
      .update(financeSavings)
      .set({
        savedCents: saving.savedCents + (into ? input.cents : -input.cents),
      })
      .where(eq(financeSavings.id, saving.id))
      .returning()
    return { saving: row, before: saving, entryId: entry.id, day: on }
  })
}

/** Deletes an account. What's in it stays spent (it left the wallet when
 * it was put in): take it out first to have it back. Its entries keep
 * their `savingId` (ids aren't reused), so Undo can link them again. */
export async function removeSaving(id: number) {
  await db.delete(financeSavings).where(eq(financeSavings.id, id))
}

// ---- AI (only when asked) ---------------------------------------------------

async function plainCall(
  system: string,
  text: string,
  logText: string,
  webSearch = false,
  signal?: AbortSignal,
) {
  const config = await llmConfig()
  if (!config) throw new Error('Add an API key in Settings first')
  const started = Date.now()
  try {
    const reply = await callModel(config, {
      system,
      turns: [{ role: 'user', text }],
      tools: [],
      webSearch,
      signal,
    })
    await logRequest({
      text: logText,
      source: 'finances',
      provider: reply.provider,
      model: reply.model,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
      costUsd: reply.costUsd,
      ok: true,
      result: reply.text.slice(0, 300),
      durationMs: Date.now() - started,
    })
    return reply
  } catch (error) {
    // Cancelled by the user: not a failure worth logging.
    if (signal?.aborted) throw new CancelledError()
    const message = error instanceof Error ? error.message : String(error)
    await logRequest({
      text: logText,
      source: 'finances',
      provider: config.provider,
      model: config.model,
      ok: false,
      result: message,
      durationMs: Date.now() - started,
    })
    throw error
  }
}

/** "HH:mm" an entry was saved, in the browser's timezone, when that was on
 * the entry's own day (else null: it was entered later). */
function savedAt(createdAt: Date, day: string, timeZone?: string) {
  try {
    const parts = new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(createdAt)
    const [date, time] = parts.split(' ')
    return date === day ? time : null
  } catch {
    return null
  }
}

/** One AI request: picks a category for each uncategorized entry (with a
 * description) among `ids`, with what was on the user's calendar that day
 * as context; returns how many got one. */
export async function categorizeEntries(ids: Array<number>, timeZone?: string) {
  const rows = (
    await db
      .select()
      .from(financeEntries)
      .where(
        and(
          inArray(financeEntries.id, ids),
          eq(financeEntries.category, UNCATEGORIZED),
        ),
      )
  ).filter((e) => e.title.trim())
  if (rows.length === 0) return 0
  const [custom, calendar] = await Promise.all([
    listCustomCategories(),
    calendarOnDays(rows.map((e) => e.day)),
  ])
  const list = (kind: 'expense' | 'income') =>
    categoriesFor(kind, custom)
      .filter((c) => c.key !== FROM_SAVINGS && c.key !== TO_SAVINGS)
      .map((c) => `${c.key} (${c.label})`)
      .join(', ')
  const describe = (e: (typeof rows)[number]) => {
    const at = savedAt(e.createdAt, e.day, timeZone)
    const on = calendar.get(e.day)
    return [
      `${e.id}: ${e.kind}, ${formatMoney(e.cents, e.currency)}, "${e.title}", on ${e.day}${at ? ` (saved at ${at})` : ''}`,
      on ? `   calendar that day: ${on.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  }
  const reply = await plainCall(
    [
      'You sort personal money entries into categories.',
      `Expense categories: ${list('expense')}.`,
      `Income categories: ${list('income')}.`,
      CALENDAR_CATEGORY_RULE,
      `Use "${UNCATEGORIZED}" only when nothing gives a clue.`,
      'Answer with only a JSON object mapping each id to a category key, e.g. {"12": "groceries"}. No other text.',
    ].join('\n'),
    rows.map(describe).join('\n'),
    `Categorize: ${rows.map((e) => e.title).join(', ')}`.slice(0, 2000),
  )
  const json = /\{[\s\S]*\}/.exec(reply.text)?.[0]
  if (!json) return 0
  let picked: Record<string, unknown>
  try {
    picked = JSON.parse(json) as Record<string, unknown>
  } catch {
    return 0
  }
  let done = 0
  for (const e of rows) {
    const key = picked[String(e.id)]
    if (typeof key !== 'string' || key === UNCATEGORIZED) continue
    if (key === TO_SAVINGS || key === FROM_SAVINGS) continue
    if (!fitsKind(e.kind, key, custom)) continue
    await db
      .update(financeEntries)
      .set({ category: key })
      .where(eq(financeEntries.id, e.id))
    done++
  }
  return done
}

/** A month in words, for the advice prompt. */
function describeMonth(
  month: string,
  data: Awaited<ReturnType<typeof loadFinances>>,
  custom: ReadonlyArray<CustomCategory>,
) {
  const totals = monthTotals(month, data.entries, data.reports)
  if (totals.length === 0) return `${monthLabel(month)}: nothing recorded.`
  return totals
    .map((t) => {
      const money = (c: number) => formatMoney(c, t.currency)
      const lines = (ls: typeof t.expenses) =>
        ls
          .map((l) => `${category(l.category, custom).label} ${money(l.cents)}`)
          .join(', ')
      return [
        `${monthLabel(month)} (${t.currency}): carried over from before ${money(t.carried)}, income ${money(t.income)}, spent ${money(t.spent)}, left at the end ${money(t.carried + t.income - t.spent)}.`,
        t.expenses.length ? `  Spent on: ${lines(t.expenses)}.` : '',
        t.incomes.length ? `  Income from: ${lines(t.incomes)}.` : '',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n')
}

/** One AI request: plain-language advice on the user's money (and their
 * question, if any), saved as a Chat conversation. */
export async function getAdvice(
  question: string,
  month: string,
  webSearch = false,
  signal?: AbortSignal,
) {
  const data = await loadFinances()
  const custom = customCategories(data.categories)
  const months = [0, 1, 2, 3, 4, 5].map((n) => addMonth(month, -n))
  const subs = data.subscriptions
  const facts = [
    `Today is ${data.today}. The month asked about is ${monthLabel(month)}${month === data.month ? ' (still going on)' : ''}.`,
    '',
    ...months.map((m) => describeMonth(m, data, custom)),
    '',
    subs.length
      ? `Recurring (the user accepts each one when it falls due): ${subs
          .map(
            (s) =>
              `${s.kind === 'income' ? 'income' : 'expense'} ${s.name} ${formatMoney(s.cents, s.currency)}, ${describeSchedule(s)} (${category(s.category, custom).label})`,
          )
          .join('; ')}. In euros, about ${formatMoney(
          subs
            .filter((s) => s.currency === 'EUR' && s.kind === 'expense')
            .reduce((sum, s) => sum + monthlyAmount(s), 0),
        )} a month out and ${formatMoney(
          subs
            .filter((s) => s.currency === 'EUR' && s.kind === 'income')
            .reduce((sum, s) => sum + monthlyAmount(s), 0),
        )} in.`
      : 'Nothing recurring.',
    data.pending.length
      ? `Due and waiting to be accepted (not counted yet): ${data.pending
          .map(
            (p) =>
              `${p.day} ${p.kind === 'income' ? '+' : '-'}${formatMoney(p.cents, p.currency)} ${p.title}`,
          )
          .join('; ')}.`
      : '',
    data.savings.length
      ? `Savings accounts (money put in counted as spent, category Savings; taken out counted as income, From savings): ${data.savings
          .map(
            (s) =>
              `${s.name} ${formatMoney(s.savedCents, s.currency)}${s.cents === null ? '' : ` of a ${formatMoney(s.cents, s.currency)} goal`}`,
          )
          .join('; ')}.`
      : 'No savings accounts.',
    data.budgets.length
      ? `Monthly budgets: ${data.budgets
          .map(
            (b) =>
              `${category(b.category, custom).label} ${formatMoney(b.cents)}`,
          )
          .join(', ')}.`
      : 'No budgets set.',
    month === data.month && data.entries.length
      ? `This month's entries: ${data.entries
          .slice(0, 150)
          .map(
            (e) =>
              `${e.day} ${e.kind === 'income' ? '+' : '-'}${formatMoney(e.cents, e.currency)} ${e.title || '(no description)'} [${category(e.category, custom).label}]`,
          )
          .join('; ')}.`
      : '',
  ].join('\n')

  const system = [
    `You are ${ASSISTANT_NAME}, a friendly money coach inside the user's personal app. The user knows nothing about personal finance: explain simply, no jargon (or explain it in a few words), no lecturing.`,
    'Base everything on their numbers below. Give: a short recap of the month (where the money went, what was left), what is going well, the 2–3 most useful things to improve, each with a concrete step and how much it could save, and a simple saving plan (e.g. pay yourself first, an emergency fund of 3–6 months of spending, the 50/30/20 split) fitted to their income. If they ask about buying or saving for something, say whether it fits and how long it would take to save for it.',
    'Money put into a savings account shows as spent (category Savings) but is still theirs, kept apart: count it as saving, not spending.',
    'What is left at the end of a month carries over into the next (an overspend too). Mention recurring expenses (subscriptions) worth checking. Note that closed months only keep totals per category. Amounts in different currencies are never converted. Never invent numbers; if there is little data, say what to track to get better advice.',
    "Answer briefly in the user's language, in markdown, with short headings or bullets.",
    `Category names: ${[...CATEGORIES, ...custom].map((c) => c.label).join(', ')}.`,
  ].join('\n')

  const ask =
    question || `How am I doing in ${monthLabel(month)}? How can I save more?`
  const reply = await plainCall(
    webSearch ? `${system}\n${WEB_SEARCH_PROMPT}` : system,
    `${facts}\n\nMy question: ${ask}`,
    ask,
    webSearch,
    signal,
  )
  if (signal?.aborted) throw new CancelledError()
  const answer = reply.text.trim() || "I couldn't come up with anything."
  // Saved as a chat, so it can be read again and carried on.
  let conversationId: number | null = null
  try {
    const { message } = await saveTurn(null, ask, {
      answer,
      result: { created: [], found: [], changed: [] },
      usage: null,
      error: null,
    })
    conversationId = message.conversationId
  } catch (error) {
    console.error("Couldn't save the advice to Chat:", error)
  }
  return { answer, conversationId }
}
