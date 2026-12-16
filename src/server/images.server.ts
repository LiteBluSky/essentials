import { createHash } from 'node:crypto'

import { eq, inArray, sql } from 'drizzle-orm'

import { db, listProfiles, profileHandle } from '@/db'
import {
  assistantChanges,
  images,
  links,
  linksBin,
  notes,
  notesBin,
} from '@/db/schema'
import type { StoredType } from '@/lib/images'

// Server-only: the pictures shown in notes and on links (lib/images.ts).

const DAY_MS = 24 * 60 * 60 * 1000
/** An unused picture is kept this long: it may be in a form that isn't
 * saved yet. */
const UNUSED_TTL_MS = DAY_MS
/** How long the assistant's changes keep the pictures Undo would bring back. */
const UNDO_TTL_MS = 7 * DAY_MS

/** What the bytes are, whatever the sender says: only plain pictures (an
 * SVG can carry scripts). */
function sniff(data: Buffer): StoredType | null {
  const ascii = (from: number, to: number) => data.toString('latin1', from, to)
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return 'image/jpeg'
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png'
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'image/gif'
  return null
}

/** Stores a picture (once: the same bytes are the same row). */
export async function saveImage(data: Buffer) {
  const type = sniff(data)
  if (!type) throw new Error('Not a picture that can be stored')
  const id = createHash('sha256').update(data).digest('hex')
  await db
    .insert(images)
    .values({ id, type, size: data.length, data })
    // Added again: its day before it can be purged starts over.
    .onConflictDoUpdate({ target: images.id, set: { createdAt: new Date() } })
  await purgeImages()
  return { id }
}

export async function loadImage(id: string) {
  return (await db.select().from(images).where(eq(images.id, id))).at(0)
}

/** Brings in pictures that are in another profile only (the assistant copied
 * or moved a note / link here). One found nowhere is left missing. */
export async function ensureImages(ids: Array<string>) {
  if (!ids.length) return
  const here = await db
    .select({ id: images.id })
    .from(images)
    .where(inArray(images.id, ids))
  let missing = ids.filter((id) => !here.some((row) => row.id === id))
  if (!missing.length) return
  for (const profile of await listProfiles()) {
    if (!missing.length) return
    try {
      const other = await profileHandle(profile.id)
      const found = await other
        .select()
        .from(images)
        .where(inArray(images.id, missing))
      for (const row of found) {
        await db
          .insert(images)
          .values({ ...row, createdAt: new Date() })
          .onConflictDoNothing()
      }
      missing = missing.filter((id) => !found.some((row) => row.id === id))
    } catch (error) {
      console.error(`Couldn't look for pictures in ${profile.name}:`, error)
    }
  }
}

/** Deletes pictures no note or link (the bins' too) uses any more. Never
 * throws: it runs on the side of something else. */
export async function purgeImages() {
  const unusedSince = new Date(Date.now() - UNUSED_TTL_MS)
  const undoSince = new Date(Date.now() - UNDO_TTL_MS)
  const seconds = (date: Date) => Math.floor(date.getTime() / 1000)
  try {
    await db.run(sql`
      delete from ${images}
      where ${images}."created_at" < ${seconds(unusedSince)}
        and not exists (select 1 from ${links} where ${links}."image" = ${images}."id")
        and not exists (select 1 from ${linksBin} where ${linksBin}."image" = ${images}."id")
        and not exists (select 1 from ${notes} where instr(${notes}."body", ${images}."id"))
        and not exists (select 1 from ${notesBin} where instr(${notesBin}."body", ${images}."id"))
        and not exists (
          select 1 from ${assistantChanges}
          where ${assistantChanges}."undone_at" is null
            and ${assistantChanges}."created_at" > ${seconds(undoSince)}
            and instr(${assistantChanges}."before", ${images}."id")
        )`)
  } catch (error) {
    console.error("Couldn't purge unused pictures:", error)
  }
}
