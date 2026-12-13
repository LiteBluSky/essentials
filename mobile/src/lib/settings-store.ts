/**
 * What Settings holds on the phone, in place of the web app's `settings` and
 * `databases` tables: secrets (API key, ntfy token, database tokens) in
 * SecureStore (the Android keystore), the rest in AsyncStorage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'

import { SETTINGS, SETTING_KEYS } from '@/lib/settings'
import type { SettingKey, SettingsFile } from '@/lib/settings'
import type { RemoteDatabase } from '~/db'

const SETTINGS_KEY = 'settings'
const DATABASES_KEY = 'databases'
const ACTIVE_KEY = 'activeDatabase'

const secretKey = (key: SettingKey) => `setting_${key}`
const tokenKey = (id: number) => `database_token_${id}`

/** Every setting ('' = unset). */
export async function loadSettings(): Promise<Record<SettingKey, string>> {
  const plain = JSON.parse(
    (await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}',
  ) as Partial<Record<SettingKey, string>>
  const entries = await Promise.all(
    SETTING_KEYS.map(async (key) => [
      key,
      SETTINGS[key].secret
        ? ((await SecureStore.getItemAsync(secretKey(key))) ?? '')
        : (plain[key] ?? ''),
    ]),
  )
  return Object.fromEntries(entries) as Record<SettingKey, string>
}

/** Saves the keys given ('' removes one); others stay as they are. */
export async function saveSettings(input: Partial<Record<SettingKey, string>>) {
  const plain = JSON.parse(
    (await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}',
  ) as Partial<Record<SettingKey, string>>
  for (const key of SETTING_KEYS) {
    const value = input[key]?.trim()
    if (value === undefined) continue
    if (SETTINGS[key].secret) {
      if (value) await SecureStore.setItemAsync(secretKey(key), value)
      else await SecureStore.deleteItemAsync(secretKey(key))
    } else if (value) {
      plain[key] = value
    } else {
      delete plain[key]
    }
  }
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(plain))
}

type StoredDatabase = Omit<RemoteDatabase, 'authToken'>

export async function loadDatabases(): Promise<Array<RemoteDatabase>> {
  const list = JSON.parse(
    (await AsyncStorage.getItem(DATABASES_KEY)) ?? '[]',
  ) as Array<StoredDatabase>
  return Promise.all(
    list.map(async (d) => ({
      ...d,
      authToken: (await SecureStore.getItemAsync(tokenKey(d.id))) ?? '',
    })),
  )
}

export async function saveDatabases(list: Array<RemoteDatabase>) {
  const before = await loadDatabases()
  for (const gone of before.filter((b) => !list.some((d) => d.id === b.id))) {
    await SecureStore.deleteItemAsync(tokenKey(gone.id))
  }
  for (const d of list) {
    if (d.authToken) await SecureStore.setItemAsync(tokenKey(d.id), d.authToken)
    else await SecureStore.deleteItemAsync(tokenKey(d.id))
  }
  const stored: Array<StoredDatabase> = list.map(({ id, name, url }) => ({
    id,
    name,
    url,
  }))
  await AsyncStorage.setItem(DATABASES_KEY, JSON.stringify(stored))
}

/** The id of the database in use (null = none picked). */
export async function loadActiveId(): Promise<number | null> {
  const value = await AsyncStorage.getItem(ACTIVE_KEY)
  return value === null ? null : Number(value)
}

export async function saveActiveId(id: number | null) {
  if (id === null) await AsyncStorage.removeItem(ACTIVE_KEY)
  else await AsyncStorage.setItem(ACTIVE_KEY, String(id))
}

/** Replaces everything with an exported settings file (from the web app's
 * Settings → Export settings). The web app's "Local" file can't be reached
 * from the phone, so with it in use there, the first remote is picked. */
export async function importSettingsFile(file: SettingsFile) {
  await saveSettings(
    Object.fromEntries(
      SETTING_KEYS.map((key) => [key, file.settings[key] ?? '']),
    ),
  )
  await saveDatabases(file.databases)
  const active =
    file.databases.find((d) => d.id === file.activeDatabase) ??
    file.databases.at(0) ??
    null
  await saveActiveId(active?.id ?? null)
}
