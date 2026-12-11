import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { parseShare } from '@/lib/share'

// The phone's Share sheet lands here (`share_target` in the manifest): a
// link opens Bookmarks' New link filled in, text opens a New note. No page
// of its own.
export const Route = createFileRoute('/share')({
  validateSearch: z.object({
    title: z.string().optional().catch(undefined),
    text: z.string().optional().catch(undefined),
    url: z.string().optional().catch(undefined),
  }),
  beforeLoad: ({ search }) => {
    const shared = parseShare(search)
    if (!shared) throw redirect({ to: '/' })
    if (shared.kind === 'link') {
      const { kind: _, ...share } = shared
      throw redirect({ to: '/bookmarks', search: { share } })
    }
    const { kind: _, ...share } = shared
    throw redirect({ to: '/notes', search: { share } })
  },
})
