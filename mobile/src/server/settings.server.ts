/**
 * Stands in for the web app's `src/server/settings.server.ts` on the phone
 * (metro.config.js swaps the file, wherever it's imported from): the same
 * functions, over the phone's settings store instead of the server's local
 * `settings` table. There are no env vars on the phone.
 */
import { SETTINGS, SETTING_KEYS } from '@/lib/settings'
import type {
  SettingKey,
  SettingsFile,
  SettingsInput,
  SettingsView,
} from '@/lib/settings'
import {
  loadActiveId,
  loadDatabases,
  loadSettings,
  saveSettings as store,
} from '~/lib/settings-store'

/** Every setting's value ('' = unset). */
export async function readSettings(): Promise<Record<SettingKey, string>> {
  return loadSettings()
}

/** The settings with secrets masked (what the Settings screen shows). */
export async function viewSettings(): Promise<SettingsView> {
  const values = await loadSettings()
  return Object.fromEntries(
    SETTING_KEYS.map((key) => {
      const value = values[key]
      const source = value ? ('saved' as const) : null
      return [
        key,
        SETTINGS[key].secret
          ? { value: '', source, ...(value && { hint: value.slice(-4) }) }
          : { value, source },
      ]
    }),
  ) as SettingsView
}

export async function saveSettings(input: SettingsInput) {
  await store(input)
}

export async function exportSettings(): Promise<SettingsFile> {
  const values = await loadSettings()
  return {
    format: 1,
    settings: Object.fromEntries(
      SETTING_KEYS.filter((key) => values[key]).map((key) => [
        key,
        values[key],
      ]),
    ),
    databases: await loadDatabases(),
    activeDatabase: await loadActiveId(),
  }
}
