import { useRef, useState } from 'react'

import { toast } from '@/components/ui/toast'
import { uploadImage } from '@/lib/images'

/**
 * Compresses and stores pictures for a form (a note's text, a link's
 * image). One that can't be read or saved is a toast. `settled()` waits for
 * those on their way, so a form can save what they add.
 */
export function useImageUpload() {
  const [count, setCount] = useState(0)
  const running = useRef(new Set<Promise<unknown>>())

  /** Runs `work` as part of the uploads (it shows as one, `settled` waits). */
  const track = async <T>(work: () => Promise<T>): Promise<T | null> => {
    setCount((n) => n + 1)
    const run = work()
    running.current.add(run)
    try {
      return await run
    } catch (error) {
      toast.add({
        title: "Couldn't add the picture",
        description: error instanceof Error ? error.message : String(error),
        type: 'error',
      })
      return null
    } finally {
      running.current.delete(run)
      setCount((n) => n - 1)
    }
  }

  return {
    uploading: count > 0,
    track,
    upload: (file: Blob) => track(() => uploadImage(file)),
    settled: async () => {
      while (running.current.size) {
        await Promise.allSettled([...running.current])
        // Let what they added reach the form's state.
        await new Promise((resolve) => setTimeout(resolve))
      }
    },
  }
}
