/**
 * Settings → Database on the phone: the remote databases (Turso) the data
 * can come from, like the web app's list (minus "Local": the phone keeps no
 * data of its own). Each change takes effect after `useRefreshAll`.
 */
import { queryOptions } from '@tanstack/react-query'

import { connectRemote } from '~/db'
import type { RemoteDatabase } from '~/db'
import {
  loadActiveId,
  loadDatabases,
  saveActiveId,
  saveDatabases,
} from '~/lib/settings-store'

export const databasesQueryOptions = queryOptions({
  queryKey: ['settings', 'databases'],
  queryFn: async () => ({
    databases: await loadDatabases(),
    activeId: await loadActiveId(),
  }),
})

/** Connects first (and brings its tables up to date), so a typo never gets
 * saved. */
async function check(url: string, authToken: string) {
  const remote = await connectRemote(url, authToken)
  remote.$client.close()
}

export type DatabaseInput = { name: string; url: string; authToken: string }

/** Adds a database; the first one is used right away. */
export async function addDatabase(input: DatabaseInput) {
  const url = input.url.trim()
  const authToken = input.authToken.trim()
  if (!/^(libsql|wss?|https?):\/\//.test(url)) {
    throw new Error('The URL starts with libsql:// (Turso shows it)')
  }
  await check(url, authToken)
  const list = await loadDatabases()
  const id = Math.max(0, ...list.map((d) => d.id)) + 1
  await saveDatabases([
    ...list,
    { id, name: input.name.trim() || 'Turso', url, authToken },
  ])
  if ((await loadActiveId()) === null) await saveActiveId(id)
  return id
}

/** Renames / points a database elsewhere. An empty token keeps the saved
 * one unless `removeToken`. */
export async function editDatabase(
  id: number,
  input: DatabaseInput & { removeToken?: boolean },
) {
  const list = await loadDatabases()
  const source = list.find((d) => d.id === id)
  if (!source) throw new Error('That database is gone')
  const url = input.url.trim()
  const authToken = input.removeToken
    ? ''
    : input.authToken.trim() || source.authToken
  if (url !== source.url || authToken !== source.authToken) {
    await check(url, authToken)
  }
  const next: RemoteDatabase = {
    id,
    name: input.name.trim() || source.name,
    url,
    authToken,
  }
  await saveDatabases(list.map((d) => (d.id === id ? next : d)))
}

export async function selectDatabase(id: number) {
  await saveActiveId(id)
}

/** Forgets one (its data stays in Turso). Not the one in use. */
export async function removeDatabase(id: number) {
  if ((await loadActiveId()) === id) {
    throw new Error('Use another database first')
  }
  await saveDatabases((await loadDatabases()).filter((d) => d.id !== id))
}

/** "libsql://name-org.turso.io" → "name-org.turso.io". */
export function hostOf(url: string) {
  return url.replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '')
}
