// The Finances app's categories: a fixed, short list (no setup needed),
// stored by key, plus any the user (or Jarvis) made (`finance_categories`,
// stored as `c<id>`). Each has a colour for the circle chart (spelled out, so
// the chart and the legend dots match in both themes; a custom one's comes
// from its id). Helpers take the custom ones as an argument (`custom`), from
// the Finances data (`useCategories` in the browser), never global state.

export const UNCATEGORIZED = 'uncategorized'

/** Money put into a savings account (an expense: it leaves the wallet) and
 * taken back out of one (income). Only the Savings tab / Jarvis's savings
 * tools make these. */
export const TO_SAVINGS = 'savings'
export const FROM_SAVINGS = 'from_savings'
export const SAVINGS_CATEGORIES: ReadonlyArray<string> = [
  TO_SAVINGS,
  FROM_SAVINGS,
]

export const EXPENSE_CATEGORIES = [
  { key: 'housing', label: 'Housing', color: 'oklch(0.62 0.19 260)' },
  { key: 'bills', label: 'Bills & utilities', color: 'oklch(0.7 0.15 230)' },
  { key: 'groceries', label: 'Groceries', color: 'oklch(0.68 0.17 150)' },
  { key: 'eating_out', label: 'Eating out', color: 'oklch(0.72 0.17 60)' },
  { key: 'transport', label: 'Transport', color: 'oklch(0.65 0.12 200)' },
  { key: 'subscriptions', label: 'Subscriptions', color: 'oklch(0.6 0.2 300)' },
  { key: 'shopping', label: 'Shopping', color: 'oklch(0.66 0.2 350)' },
  { key: 'health', label: 'Health', color: 'oklch(0.64 0.21 25)' },
  { key: 'fun', label: 'Entertainment', color: 'oklch(0.8 0.16 90)' },
  { key: 'travel', label: 'Travel & holidays', color: 'oklch(0.6 0.13 180)' },
  { key: 'education', label: 'Education', color: 'oklch(0.55 0.15 280)' },
  { key: 'gifts', label: 'Gifts', color: 'oklch(0.7 0.16 0)' },
  { key: 'other', label: 'Other', color: 'oklch(0.6 0.03 260)' },
  { key: TO_SAVINGS, label: 'Savings', color: 'oklch(0.58 0.14 165)' },
] as const

export const INCOME_CATEGORIES = [
  { key: 'salary', label: 'Salary', color: 'oklch(0.62 0.17 150)' },
  { key: 'paid_back', label: 'Paid back', color: 'oklch(0.7 0.14 200)' },
  { key: 'extra', label: 'Other income', color: 'oklch(0.75 0.15 90)' },
  { key: FROM_SAVINGS, label: 'From savings', color: 'oklch(0.7 0.11 165)' },
] as const

const NONE = {
  key: UNCATEGORIZED,
  label: 'Uncategorized',
  color: 'oklch(0.75 0 0)',
} as const

export const CATEGORIES = [
  ...EXPENSE_CATEGORIES,
  ...INCOME_CATEGORIES,
  NONE,
] as const

/** A category's key: a built-in one's or `c<id>` for a custom one. */
export type CategoryKey = string

export type EntryKind = 'expense' | 'income'

export type Category = { key: string; label: string; color: string }

/** A category the user made. */
export type CustomCategory = Category & { id: number; kind: EntryKind }

/** The longest name a custom category takes. */
export const CATEGORY_NAME_MAX = 40

export const customKey = (id: number) => `c${id}`

/** The custom category's id in a key (`c12` → 12), else null. */
export function customId(key: string) {
  const match = /^c(\d+)$/.exec(key)
  return match ? Number(match[1]) : null
}

/** The custom categories as categories, in the order made. */
export function customCategories(
  rows: ReadonlyArray<{ id: number; kind: EntryKind; name: string }>,
): Array<CustomCategory> {
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    key: customKey(r.id),
    label: r.name,
    // Spread round the wheel by id, apart from neighbours.
    color: `oklch(0.66 0.15 ${(r.id * 67 + 15) % 360})`,
  }))
}

type Custom = ReadonlyArray<CustomCategory>

/** The categories an entry of this kind can have: the fixed ones, then the
 * user's own, uncategorized last. */
export function categoriesFor(
  kind: EntryKind,
  custom: Custom = [],
): Array<Category> {
  return [
    ...(kind === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES),
    ...custom.filter((c) => c.kind === kind),
    NONE,
  ]
}

/** The categories to pick from by hand: not the savings ones (the Savings
 * tab makes those), unless the entry already has one. */
export function pickableCategories(
  kind: EntryKind,
  current?: string,
  custom: Custom = [],
) {
  return categoriesFor(kind, custom).filter(
    (c) => !SAVINGS_CATEGORIES.includes(c.key) || c.key === current,
  )
}

/** Expense categories that can have a monthly budget (not Savings, not
 * uncategorized). */
export function budgetCategories(custom: Custom = []): Array<Category> {
  return categoriesFor('expense', custom).filter(
    (c) => c.key !== TO_SAVINGS && c.key !== UNCATEGORIZED,
  )
}

/** Whether `key` is a category an entry of this kind can have. */
export function fitsKind(kind: EntryKind, key: string, custom: Custom = []) {
  return categoriesFor(kind, custom).some((c) => c.key === key)
}

/** A category by key (a gone custom one reads as uncategorized). */
export function category(key: string, custom: Custom = []): Category {
  return (
    CATEGORIES.find((c) => c.key === key) ??
    custom.find((c) => c.key === key) ??
    NONE
  )
}
