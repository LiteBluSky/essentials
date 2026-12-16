import { createFileRoute } from '@tanstack/react-router'

import { MAX_STORED_BYTES } from '@/lib/images'

// Stores a picture (its bytes, already compressed by the browser:
// lib/images.ts) and answers with its id. A route rather than a server
// function so the bytes travel as they are, not as base64. No auth by design
// (see CLAUDE.md).
export const Route = createFileRoute('/api/images/')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const tooBig = () =>
          Response.json({ error: 'That picture is too big' }, { status: 413 })
        if (Number(request.headers.get('content-length')) > MAX_STORED_BYTES) {
          return tooBig()
        }
        const data = Buffer.from(await request.arrayBuffer())
        if (data.length > MAX_STORED_BYTES) return tooBig()
        const { saveImage } = await import('@/server/images.server')
        try {
          return Response.json(await saveImage(data))
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : String(error) },
            { status: 400 },
          )
        }
      },
    },
  },
})
