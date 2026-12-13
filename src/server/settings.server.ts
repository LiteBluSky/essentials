import { eq } from 'drizzle-orm'

import { ACTIVE_DATABASE_KEY, localDb as db } from '@/db'
import { databases, settings } from '@/db/schema'
import { SETTINGS, SETTING_KEYS } from '@/lib/settings'
import type {
  SettingKey,
  SettingsFile,
  SettingsInput,
  SettingsView,
} from '@/lib/settings'

// Server-only. Saved settings win over the env var of the same name. Always
// the local file, whichever database the data comes from.

/** Every setting's effective value ('' = unset). */
export async function readSettings(): Promise<Record<SettingKey, string>> {
  const rows = await db.select().from(settings)
  const saved = new Map(rows.map((row) => [row.key, row.value]))
  return Object.fromEntries(
    SETTING_KEYS.map((key) => [
      key,
      (saved.get(key) ?? process.env[key] ?? '').trim(),
    ]),
  ) as Record<SettingKey, string>
}

/** The settings as the browser may see them: secrets masked. */
export async function viewSettings(): Promise<SettingsView> {
  const rows = await db.select().from(settings)
  const saved = new Map(rows.map((row) => [row.key, row.value]))
  return Object.fromEntries(
    SETTING_KEYS.map((key) => {
      const fromDb = saved.get(key)
      const fromEnv = process.env[key]?.trim()
      const value = fromDb ?? fromEnv ?? ''
      const source = fromDb ? 'saved' : fromEnv ? 'env' : null
      return [
        key,
        SETTINGS[key].secret
          ? { value: '', source, ...(value && { hint: value.slice(-4) }) }
          : { value, source },
      ]
    }),
  ) as SettingsView
}

/** Settings → Export settings: every effective setting (secrets included),
 * the remote databases with their tokens and the one in use, to set up
 * another device (the phone app). */
export async function exportSettings(): Promise<SettingsFile> {
  const values = await readSettings()
  const remotes = await db
    .select({
      id: databases.id,
      name: databases.name,
      url: databases.url,
      authToken: databases.authToken,
    })
    .from(databases)
    .orderBy(databases.createdAt)
  const active = await db
    .select()
    .from(settings)
    .where(eq(settings.key, ACTIVE_DATABASE_KEY))
    .get()
  return {
    format: 1,
    settings: Object.fromEntries(
      SETTING_KEYS.filter((key) => values[key]).map((key) => [
        key,
        values[key],
      ]),
    ),
    databases: remotes,
    activeDatabase: active ? Number(active.value) : null,
  }
}

export async function saveSettings(input: SettingsInput) {
  await db.transaction(async (tx) => {
    for (const key of SETTING_KEYS) {
      const value = input[key]
      if (value === undefined) continue
      if (value === '') {
        await tx.delete(settings).where(eq(settings.key, key))
      } else {
        await tx
          .insert(settings)
          .values({ key, value })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value, updatedAt: new Date() },
          })
      }
    }
  })
}
