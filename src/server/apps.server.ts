import { eq } from 'drizzle-orm'

import { db } from '@/db'
import { profileSettings } from '@/db/schema'
import { APPS } from '@/lib/apps'
import type { AppPath } from '@/lib/apps'

// Server-only. Which apps the profile in use hides (`HIDDEN_APPS` in
// `profile_settings`, its own database). Only import from apps.functions.ts.

const KEY = 'HIDDEN_APPS'
const PATHS = new Set<string>(APPS.map((app) => app.path))

export async function loadHiddenApps(): Promise<Array<AppPath>> {
  const row = (
    await db
      .select({ value: profileSettings.value })
      .from(profileSettings)
      .where(eq(profileSettings.key, KEY))
  ).at(0)
  if (!row) return []
  try {
    const parsed: unknown = JSON.parse(row.value)
    return Array.isArray(parsed)
      ? (parsed.filter((p) => PATHS.has(p as string)) as Array<AppPath>)
      : []
  } catch {
    return []
  }
}

/** At least one app always stays shown. */
export async function saveHiddenApps(hidden: Array<AppPath>) {
  const value = [...new Set(hidden)].filter((p) => PATHS.has(p))
  if (value.length >= APPS.length) throw new Error('Keep at least one app')
  await db
    .insert(profileSettings)
    .values({ key: KEY, value: JSON.stringify(value) })
    .onConflictDoUpdate({
      target: profileSettings.key,
      set: { value: JSON.stringify(value), updatedAt: new Date() },
    })
}
