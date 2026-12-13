import { sql } from 'drizzle-orm'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import { MIGRATIONS } from '~/migrations.gen'

const MIGRATIONS_TABLE = '__drizzle_migrations'

/** The same steps as drizzle's libsql migrator (same table, same rows), with
 * the migrations bundled into the app (scripts/bundle-migrations.mjs)
 * instead of read from disk, so the phone and the server agree on what's
 * applied. Refuses a database a newer version already migrated: its tables
 * may not match this app's code. */
export async function migrate(
  target: LibSQLDatabase<Record<string, unknown>>,
  migrations = MIGRATIONS,
) {
  await target.run(sql`
    CREATE TABLE IF NOT EXISTS ${sql.identifier(MIGRATIONS_TABLE)} (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric
    )
  `)
  const rows = await target.values<[unknown, string, unknown]>(
    sql`SELECT id, hash, created_at FROM ${sql.identifier(MIGRATIONS_TABLE)} ORDER BY created_at DESC LIMIT 1`,
  )
  const last = rows[0] ? Number(rows[0][2]) : null
  const newest = migrations.at(-1)?.folderMillis ?? 0
  if (last !== null && last > newest) {
    throw new Error(
      'This database was updated by a newer version of the app. Update the app on this phone.',
    )
  }
  const pending = migrations.filter(
    (m) => last === null || last < m.folderMillis,
  )
  if (pending.length === 0) return
  const statements = pending.flatMap((m) => [
    ...m.sql.filter((s) => s.trim()).map((s) => target.run(sql.raw(s))),
    target.run(
      sql`INSERT INTO ${sql.identifier(MIGRATIONS_TABLE)} ("hash", "created_at") VALUES(${m.hash}, ${m.folderMillis})`,
    ),
  ])
  // Like drizzle's: the client's `migrate` runs them as one batch with
  // foreign keys off (table rebuilds would trip them otherwise).
  const { session } = target as unknown as {
    session: { migrate: (queries: typeof statements) => Promise<unknown> }
  }
  await session.migrate(statements)
}
