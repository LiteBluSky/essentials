/**
 * The phone's stand-in for the web app's `src/db/index.ts` (Metro and
 * tsconfig map `@/db` here), so the shared `src/server/*.server.ts` code runs
 * unchanged. Same exports, but:
 * - the data is always in a remote libSQL database (Turso), over HTTPS with
 *   the plain-JS client: no native driver, no local data file;
 * - the database list and which one is in use come from the phone's own
 *   settings (`~/lib/settings-store`), not a local `databases` table.
 */
import { createClient } from '@libsql/client/web'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql/web'

import * as schema from '@/db/schema'
import { migrate } from '~/migrate'

export type Db = ReturnType<typeof open>

/** A remote database saved on the phone. */
export type RemoteDatabase = {
  id: number
  name: string
  url: string
  authToken: string
}

/** WebSockets, not HTTP: on Turso (protocol v3) the HTTP client runs a
 * transaction's statements through a streamed response body, which React
 * Native's fetch can't read; the WebSocket client has no such need, and
 * reconnects by itself when the phone drops the connection (sleep, another
 * network). The web client would turn `libsql://` into HTTPS, so it's
 * spelled out here. */
function wsUrl(url: string) {
  return url.replace(/^libsql:\/\//, 'wss://')
}

function open(url: string, authToken?: string) {
  const client = createClient({
    url: wsUrl(url),
    authToken: authToken || undefined,
  })
  return drizzle({ client, schema })
}

/** Opens a remote libSQL database (Turso, sqld), checks it answers and
 * brings its schema up to date. Throws if it can't. */
export async function connectRemote(url: string, authToken: string) {
  const remote = open(url, authToken)
  try {
    await remote.run(sql`select 1`)
    await migrate(remote)
    return remote
  } catch (error) {
    remote.$client.close()
    throw error
  }
}

/** What the data is read from now (`id` null: none picked yet). */
export type ActiveDatabase = {
  id: number | null
  name: string
  startupError?: { name: string; message: string }
}

let current: Db | null = null
let active: ActiveDatabase = { id: null, name: 'None' }

export function activeDatabase(): ActiveDatabase {
  return active
}

/** A rename of the database in use (same connection). */
export function renameActive(name: string) {
  active = { ...active, name }
}

/** Points `db` at another database (the caller saves the choice). */
export function setActive(next: Db | null, info: ActiveDatabase) {
  const previous = current
  current = next
  active = info
  if (previous && previous !== next) previous.$client.close()
  if (info.id !== null) closeIdle(info.id)
}

/** The databases saved on the phone; set by the settings store. */
let remotes: Array<RemoteDatabase> = []
export function setRemotes(list: Array<RemoteDatabase>) {
  remotes = list
  forgetIdle(list.map((r) => r.id))
}

/** A profile: a remote database (the phone has no local data file, so no
 * "Local" one). */
export type Profile = { id: number | null; name: string; active: boolean }

export async function listProfiles(): Promise<Array<Profile>> {
  return remotes.map((r) => ({
    id: r.id,
    name: r.name,
    active: r.id === active.id,
  }))
}

const idle = new Map<number, { url: string; authToken: string; data: Db }>()

function closeIdle(id: number) {
  idle.get(id)?.data.$client.close()
  idle.delete(id)
}

/** A handle on a profile's data whether it's in use or not. */
export async function profileHandle(id: number | null): Promise<Db> {
  if (id === null || id === active.id) return requireCurrent()
  const source = remotes.find((r) => r.id === id)
  if (!source) {
    closeIdle(id)
    throw new Error('That database was removed')
  }
  const kept = idle.get(id)
  if (kept && kept.url === source.url && kept.authToken === source.authToken) {
    return kept.data
  }
  closeIdle(id)
  const data = await connectRemote(source.url, source.authToken)
  idle.set(id, { url: source.url, authToken: source.authToken, data })
  return data
}

/** Closes idle connections to databases no longer in the list. */
export function forgetIdle(keep: Array<number>) {
  for (const id of idle.keys()) if (!keep.includes(id)) closeIdle(id)
}

/** Within `fn`, `db` is `handle` instead of the database in use. The phone
 * runs one request at a time, so a swapped variable does what the server's
 * AsyncLocalStorage does. */
let scoped: Db | null = null
export async function withDatabase<T>(handle: Db, fn: () => Promise<T>) {
  const previous = scoped
  scoped = handle
  try {
    return await fn()
  } finally {
    scoped = previous
  }
}

function requireCurrent(): Db {
  if (!current) throw new Error('No database yet: add one in Settings')
  return current
}

/** The data: the database in use, or the one `withDatabase` scoped. */
export const db = new Proxy({} as Db, {
  get(_, prop) {
    const target = scoped ?? requireCurrent()
    const value = Reflect.get(target, prop, target) as unknown
    return typeof value === 'function'
      ? (value as (...args: Array<unknown>) => unknown).bind(target)
      : value
  },
})

/** The web app's local file holds `settings` + `databases`; the phone keeps
 * those in its own store (`~/lib/settings-store`, `~/server/settings.server`).
 * Only here so the shared files that mention it still type-check; using it
 * is a bug. */
export const localDb = new Proxy({} as Db, {
  get() {
    throw new Error('No local database on the phone')
  },
})

export const ACTIVE_DATABASE_KEY = 'ACTIVE_DATABASE'
