import { View } from 'react-native'

import { category, pickableCategories } from '@/lib/finances/categories'
import type { EntryKind } from '@/lib/finances/categories'
import { CURRENCIES } from '@/lib/finances/money'
import { useTheme } from '~/ui/theme'

/** `oklch(L C H)` (the categories' colours) → `#rrggbb`: React Native
 * doesn't read oklch. */
export function oklchToHex(value: string) {
  const match = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(value)
  if (!match) return value
  const [l, c, h] = match.slice(1).map(Number)
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]
  return `#${linear
    .map((x) => {
      const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
      return Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0')
    })
    .join('')}`
}

export const categoryColor = (key: string) => oklchToHex(category(key).color)

export function categoryOptions(kind: EntryKind, current?: string) {
  return pickableCategories(kind, current).map((c) => ({ value: c.key as string, label: c.label }))
}

export const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c as string, label: c }))

/** A thin progress bar (budgets, savings goals, category shares). */
export function Bar({ ratio, color }: { ratio: number; color: string }) {
  const { c } = useTheme()
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: c.muted, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.min(1, Math.max(0, ratio)) * 100}%`,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
        }}
      />
    </View>
  )
}

/** Digits typed like a till: they come in from the right (6 → 0.06). */
export function tillCents(digits: string) {
  const n = Number(digits.replace(/\D/g, '').slice(0, 11) || '0')
  return n
}
