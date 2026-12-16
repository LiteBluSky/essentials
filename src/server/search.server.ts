import { eq } from 'drizzle-orm'

import { db, listProfiles, profileHandle, withDatabase } from '@/db'
import {
  folders as bookmarkFolders,
  contactFolders,
  contacts,
  links,
  noteFolders,
  notes,
  passwordFolders,
  passwords,
  taskFolders,
  tasks,
} from '@/db/schema'
import { matchWords, searchWords } from '@/lib/fold'
import { withoutImageUrls } from '@/lib/images'
import { SEARCH_LIMIT } from '@/lib/global-search'
import type {
  ReferenceInput,
  SearchResult,
  SearchResults,
} from '@/lib/global-search'
import { noteLabel } from '@/lib/notes/tree'

// Server-only DB helpers for the global search (shared by every app). Only
// import from search.functions.ts.

/** The rows having every word (or nearly: typos are forgiven, see
 * `matchWords`) in their name or `other` text, best first: fewest typos,
 * then those whose name has every word, then the latest edited; at most
 * SEARCH_LIMIT. No words: the latest edited. Done here rather than in SQL
 * (which can't forgive a typo): one person's data is small. */
function best<T extends { updatedAt: Date }>(
  rows: Array<T>,
  words: Array<string>,
  name: (row: T) => string,
  other: (row: T) => Array<string | null> = () => [],
) {
  const latest = (a: T, b: T) => b.updatedAt.getTime() - a.updatedAt.getTime()
  if (!words.length) return [...rows].sort(latest).slice(0, SEARCH_LIMIT)
  return rows
    .flatMap((row) => {
      const typos = matchWords(
        [name(row), ...other(row).map((t) => t ?? '')],
        words,
      )
      if (typos === null) return []
      const inName = matchWords([name(row)], words) !== null ? 0 : 1
      return [{ row, typos, inName }]
    })
    .sort(
      (a, b) =>
        a.typos - b.typos || a.inName - b.inName || latest(a.row, b.row),
    )
    .slice(0, SEARCH_LIMIT)
    .map((r) => r.row)
}

type FolderTable =
  | typeof bookmarkFolders
  | typeof noteFolders
  | typeof taskFolders
  | typeof contactFolders
  | typeof passwordFolders

// Each folder's path ("A / B"), from every folder of the app (a small table).
async function folderPaths(table: FolderTable) {
  const rows = await db
    .select({ id: table.id, name: table.name, parentId: table.parentId })
    .from(table)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const cache = new Map<number, string>()
  const path = (folderId: number | null): string => {
    if (folderId === null) return ''
    const cached = cache.get(folderId)
    if (cached !== undefined) return cached
    const folder = byId.get(folderId)
    if (!folder) return ''
    const parent = path(folder.parentId)
    const value = parent ? `${parent} / ${folder.name}` : folder.name
    cache.set(folderId, value)
    return value
  }
  return path
}

async function searchFolders(
  table: FolderTable,
  words: Array<string>,
  path: (id: number | null) => string,
): Promise<Array<SearchResult>> {
  const rows = await db
    .select({
      id: table.id,
      name: table.name,
      parentId: table.parentId,
      updatedAt: table.updatedAt,
    })
    .from(table)
  return best(rows, words, (f) => f.name).map((f) => ({
    kind: 'folder',
    id: f.id,
    label: f.name,
    path: path(f.parentId),
  }))
}

async function searchBookmarks(words: Array<string>) {
  const path = await folderPaths(bookmarkFolders)
  const [folders, items] = await Promise.all([
    searchFolders(bookmarkFolders, words, path),
    db
      .select({
        id: links.id,
        title: links.title,
        url: links.url,
        folderId: links.folderId,
        description: links.description,
        updatedAt: links.updatedAt,
      })
      .from(links)
      .then((rows) =>
        best(
          rows,
          words,
          (r) => r.title,
          (r) => [r.url, r.description],
        ),
      ),
  ])
  return [
    ...folders,
    ...items.map((l): SearchResult => ({
      kind: 'item',
      id: l.id,
      label: l.title,
      path: path(l.folderId),
      url: l.url,
    })),
  ]
}

async function searchNotes(words: Array<string>) {
  const path = await folderPaths(noteFolders)
  const [folders, items] = await Promise.all([
    searchFolders(noteFolders, words, path),
    db
      .select({
        id: notes.id,
        title: notes.title,
        body: notes.body,
        folderId: notes.folderId,
        updatedAt: notes.updatedAt,
      })
      .from(notes)
      .then((rows) =>
        best(
          rows,
          words,
          (r) => r.title,
          (r) => [withoutImageUrls(r.body)],
        ),
      ),
  ])
  return [
    ...folders,
    ...items.map((n): SearchResult => ({
      kind: 'item',
      id: n.id,
      // The body only makes the label of an untitled note; not sent.
      label: noteLabel(n),
      path: path(n.folderId),
    })),
  ]
}

async function searchTasks(words: Array<string>) {
  const path = await folderPaths(taskFolders)
  const [folders, items] = await Promise.all([
    searchFolders(taskFolders, words, path),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        folderId: tasks.folderId,
        completedAt: tasks.completedAt,
        description: tasks.description,
        updatedAt: tasks.updatedAt,
      })
      .from(tasks)
      .then((rows) =>
        best(
          rows,
          words,
          (r) => r.title,
          (r) => [r.description],
        ),
      ),
  ])
  return [
    ...folders,
    ...items.map((t): SearchResult => ({
      kind: 'item',
      id: t.id,
      label: t.title,
      path: path(t.folderId),
      done: t.completedAt !== null,
    })),
  ]
}

async function searchContacts(words: Array<string>) {
  const path = await folderPaths(contactFolders)
  const [folders, items] = await Promise.all([
    searchFolders(contactFolders, words, path),
    db
      .select({
        id: contacts.id,
        name: contacts.name,
        folderId: contacts.folderId,
        phone: contacts.phone,
        email: contacts.email,
        address: contacts.address,
        knownFrom: contacts.knownFrom,
        description: contacts.description,
        updatedAt: contacts.updatedAt,
      })
      .from(contacts)
      .then((rows) =>
        best(
          rows,
          words,
          (r) => r.name,
          (r) => [r.phone, r.email, r.address, r.knownFrom, r.description],
        ),
      ),
  ])
  return [
    ...folders,
    ...items.map((c): SearchResult => ({
      kind: 'item',
      id: c.id,
      label: c.name,
      path: path(c.folderId),
    })),
  ]
}

// Passwords by name, username and website (the secrets are sealed anyway).
async function searchPasswords(words: Array<string>) {
  const path = await folderPaths(passwordFolders)
  const [folders, items] = await Promise.all([
    searchFolders(passwordFolders, words, path),
    db
      .select({
        id: passwords.id,
        name: passwords.name,
        folderId: passwords.folderId,
        username: passwords.username,
        url: passwords.url,
        updatedAt: passwords.updatedAt,
      })
      .from(passwords)
      .then((rows) =>
        best(
          rows,
          words,
          (r) => r.name,
          (r) => [r.username, r.url],
        ),
      ),
  ])
  return [
    ...folders,
    ...items.map((p): SearchResult => ({
      kind: 'item',
      id: p.id,
      label: p.name,
      path: path(p.folderId),
    })),
  ]
}

/** Up to SEARCH_LIMIT folders and items per app matching every word of
 * `query`, typos forgiven (in a name, URL, description, note body or contact detail).
 * Passwords only for the person's own search (`z`), never for Jarvis. */
export async function search(
  query: string,
  { withPasswords = false }: { withPasswords?: boolean } = {},
): Promise<SearchResults> {
  const words = searchWords(query)
  const [bookmarks, notesFound, tasksFound, contactsFound, passwordsFound] =
    await Promise.all([
      searchBookmarks(words),
      searchNotes(words),
      searchTasks(words),
      searchContacts(words),
      withPasswords ? searchPasswords(words) : [],
    ])
  return {
    bookmarks,
    notes: notesFound,
    tasks: tasksFound,
    contacts: contactsFound,
    passwords: passwordsFound,
  }
}

const ITEM_TABLES = { bookmarks: links, notes, tasks, contacts }
/** Each app's name column, to tell an id that still means the item. */
const NAME_COLUMNS = {
  bookmarks: links.title,
  notes: notes.title,
  tasks: tasks.title,
  contacts: contacts.name,
}

/** A name as a reference writes it (`formatReference`), for comparing. */
function sameName(a: string) {
  return a.replace(/[()]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export type FoundReference = {
  id: number
  url?: string
  /** Set when it was found in another profile than the one looked in
   * first: null = Local, else a remote database's id. Opening it switches
   * there. */
  profile?: number | null
}

/**
 * The item a reference points at. Ids belong to one profile, so an id is
 * trusted when the item still has the reference's name: first in the
 * profile the reference names (else the one in use), then in every other
 * profile (Jarvis may have made it there and written the reference without
 * saying so), by id + name or by exact name. Only then, loosely where it
 * was first looked: by id alone (renamed), else the best name match.
 * Bookmarks come with their URL.
 */
export async function findReference({
  profile,
  ...input
}: ReferenceInput): Promise<FoundReference | null> {
  const profiles = await listProfiles()
  const first =
    profile === undefined ? profiles.find((p) => p.active)!.id : profile
  const inProfile = async (id: number | null, strict: boolean) => {
    try {
      const handle = await profileHandle(id)
      return await withDatabase(handle, () => findHere(input, strict))
    } catch {
      return null // Removed, or can't be reached right now.
    }
  }
  const own = await inProfile(first, true)
  if (own) return profile === undefined ? own : { ...own, profile }
  for (const other of profiles) {
    if (other.id === first) continue
    const found = await inProfile(other.id, true)
    if (found) return { ...found, profile: other.id }
  }
  const loose = await inProfile(first, false)
  if (loose) return profile === undefined ? loose : { ...loose, profile }
  return null
}

async function findHere(
  { app, id, name }: Omit<ReferenceInput, 'profile'>,
  /** Only an id whose item has the same name, or an exact name. */
  strict: boolean,
): Promise<FoundReference | null> {
  const want = sameName(name)
  let found: number | null = null
  if (id !== null) {
    const table = ITEM_TABLES[app]
    const row = (
      await db
        .select({ id: table.id, name: NAME_COLUMNS[app] })
        .from(table)
        .where(eq(table.id, id))
    ).at(0)
    if (row && (!strict || !want || sameName(row.name) === want)) {
      found = row.id
    }
  }
  if (found === null && want) {
    const items = (await search(name))[app].filter((r) => r.kind === 'item')
    const exact = items.find((r) => sameName(r.label) === want)
    found = (exact ?? (strict ? undefined : items.at(0)))?.id ?? null
  }
  if (found === null) return null
  if (app !== 'bookmarks') return { id: found }
  const link = (
    await db.select({ url: links.url }).from(links).where(eq(links.id, found))
  ).at(0)
  return link ? { id: found, url: link.url } : null
}
