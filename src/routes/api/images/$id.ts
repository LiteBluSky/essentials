import { createFileRoute } from '@tanstack/react-router'

import { IMAGE_ID } from '@/lib/images'

// A stored picture. Its id is the hash of its bytes, so it never changes and
// the browser can keep it.
export const Route = createFileRoute('/api/images/$id')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { loadImage } = await import('@/server/images.server')
        const image = IMAGE_ID.test(params.id)
          ? await loadImage(params.id)
          : undefined
        if (!image) return new Response('Not found', { status: 404 })
        return new Response(new Uint8Array(image.data), {
          headers: {
            'content-type': image.type,
            'cache-control': 'private, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
          },
        })
      },
    },
  },
})
