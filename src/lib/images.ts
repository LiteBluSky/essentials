import { z } from 'zod'

import { base64 } from '@/lib/attachments'
import { scaledCanvas, toBlob } from '@/lib/canvas'

// Pictures in notes (`![name](/api/images/<id>)`) and on links. They're
// compressed here, in the browser, and stored in the database (`images`)
// under the SHA-256 of what's stored; the original is never kept. Drawing
// them again also drops their EXIF data (where a photo was taken).

/** Longest side of a stored picture. */
const MAX_EDGE = 1600
/** Quality is lowered (down to the last one) until it's under this. */
const TARGET_BYTES = 300 * 1024
const QUALITIES = [0.8, 0.7, 0.6, 0.5]
/** A GIF up to this is kept as it is, so it still moves. */
const MAX_GIF_BYTES = 1024 * 1024
/** The most the server takes for one picture (compressed). */
export const MAX_STORED_BYTES = 2 * 1024 * 1024

export const STORED_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/gif',
] as const
export type StoredType = (typeof STORED_TYPES)[number]

export const IMAGE_ID = /^[0-9a-f]{64}$/
const IMAGE_PATH = '/api/images/'
const IMAGE_URL = /\/api\/images\/([0-9a-f]{64})/g

export function imageUrl(id: string) {
  return IMAGE_PATH + id
}

/** The stored picture an address points at; null = somewhere else. */
export function imageIdOf(url: string) {
  return new RegExp(`^${IMAGE_URL.source}$`).exec(url)?.[1] ?? null
}

/** The stored pictures a text shows, each once. */
export function imageIds(text: string): Array<string> {
  return [...new Set([...text.matchAll(IMAGE_URL)].map((m) => m[1]))]
}

/** The text without its pictures' addresses, for searching: their ids are
 * random letters and digits, which a search would find words in. */
export function withoutImageUrls(text: string) {
  return text.replace(IMAGE_URL, '')
}

/** In an export file: the pictures its items show, as `data:` addresses by
 * id. */
export const importedImages = z
  .record(
    z.string().regex(IMAGE_ID),
    z.string().regex(/^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/),
  )
  .optional()

// ---- Browser -----------------------------------------------------------------

async function compress(file: Blob): Promise<Blob> {
  if (file.type === 'image/gif' && file.size <= MAX_GIF_BYTES) return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error("That isn't a picture this browser can read")
  }
  try {
    let canvas = scaledCanvas(bitmap, MAX_EDGE)
    let type = 'image/webp'
    let best: Blob | null = null
    for (const quality of QUALITIES) {
      let blob = await toBlob(canvas, type, quality)
      // Safari can't write WebP (it answers with a PNG): JPEG there, on
      // white since it has no transparency.
      if (blob.type !== type) {
        type = 'image/jpeg'
        canvas = scaledCanvas(bitmap, MAX_EDGE, '#fff')
        blob = await toBlob(canvas, type, quality)
      }
      best = blob
      if (blob.size <= TARGET_BYTES) break
    }
    return best!
  } finally {
    bitmap.close()
  }
}

async function send(blob: Blob): Promise<string> {
  const res = await fetch('/api/images', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: blob,
  })
  const answer = (await res.json().catch(() => null)) as {
    id?: string
    error?: string
  } | null
  if (!res.ok || !answer?.id) {
    throw new Error(answer?.error ?? "Couldn't save the picture")
  }
  return answer.id
}

/** Compresses a picture and stores it; resolves to its id. */
export async function uploadImage(file: Blob) {
  return send(await compress(file))
}

async function fetchImage(id: string): Promise<Blob | null> {
  const res = await fetch(imageUrl(id))
  return res.ok ? res.blob() : null
}

/** Pictures as `data:` addresses, by id (ones that are gone left out), for
 * a file that stands on its own. */
export async function imageDataUrls(ids: Array<string>) {
  const out: Record<string, string> = {}
  for (const id of ids) {
    const blob = await fetchImage(id)
    if (blob) {
      out[id] = `data:${blob.type};base64,${base64(await blob.arrayBuffer())}`
    }
  }
  return out
}

/** Stores the pictures that came with an import, as they are (so they keep
 * their ids). */
export async function importImages(images: Record<string, string>) {
  for (const dataUrl of Object.values(images)) {
    const data = dataUrl.slice(dataUrl.indexOf(',') + 1)
    await send(new Blob([fromBase64(data)]))
  }
}

export function fromBase64(data: string) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
}

export type JpegImage = { data: string; width: number; height: number }

/** Pictures as JPEG, by id: a PDF can't hold WebP. */
export async function imageJpegs(ids: Array<string>) {
  const out = new Map<string, JpegImage>()
  for (const id of ids) {
    const blob = await fetchImage(id)
    if (!blob) continue
    const bitmap = await createImageBitmap(blob)
    const canvas = scaledCanvas(bitmap, MAX_EDGE, '#fff')
    bitmap.close()
    out.set(id, {
      data: canvas.toDataURL('image/jpeg', 0.85),
      width: canvas.width,
      height: canvas.height,
    })
  }
  return out
}
