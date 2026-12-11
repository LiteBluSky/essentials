import { z } from 'zod'

// What the phone's Share sheet sends to the installed app (`share_target`
// in the manifest → `/share?title=&text=&url=`), turned into a new link or
// a new note. Android's Chrome puts a page's link in `text`, so a URL is
// looked for there too.

export const linkDraft = z.object({
  title: z.string().max(255),
  url: z.string().max(2048),
  description: z.string().max(1000),
})
export type LinkDraft = z.infer<typeof linkDraft>

export const noteDraft = z.object({
  title: z.string().max(255),
  body: z.string().max(500_000),
})
export type NoteDraft = z.infer<typeof noteDraft>

export type Shared =
  ({ kind: 'link' } & LinkDraft) | ({ kind: 'note' } & NoteDraft)

const URL_RE = /https?:\/\/[^\s<>"]+/i

const clip = (s: string, max: number) => s.slice(0, max).trim()

export function parseShare({
  title = '',
  text = '',
  url = '',
}: {
  title?: string
  text?: string
  url?: string
}): Shared | null {
  title = title.trim()
  text = text.trim()
  url = url.trim()
  const found = url || (text.match(URL_RE)?.[0] ?? '')
  if (found) {
    // What's left of the text once the link is out (often the page's title).
    const rest = text
      .replace(found, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, '')
    return {
      kind: 'link',
      url: found.slice(0, 2048),
      title: clip(title || rest, 255),
      description: title && rest !== title ? clip(rest, 1000) : '',
    }
  }
  if (!title && !text) return null
  return {
    kind: 'note',
    title: clip(text ? title : '', 255),
    body: (text || title).slice(0, 500_000),
  }
}
