import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import type { QueryKey } from '@tanstack/react-query'

import { useToast } from '~/ui/overlays'

/** Runs a change, then refreshes `invalidate`; a failure is an error toast
 * (`failure` is its title) and resolves undefined. */
export function useAction<TArgs extends Array<unknown>, TOut>(
  fn: (...args: TArgs) => Promise<TOut>,
  {
    invalidate,
    failure = "Couldn't do that",
  }: { invalidate: Array<QueryKey>; failure?: string },
) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const keys = JSON.stringify(invalidate)
  const run = useCallback(
    async (...args: TArgs): Promise<TOut | undefined> => {
      setPending(true)
      try {
        return await fn(...args)
      } catch (error) {
        toast({
          title: failure,
          description: error instanceof Error ? error.message : String(error),
          type: 'error',
        })
        return undefined
      } finally {
        setPending(false)
        await Promise.all(
          (JSON.parse(keys) as Array<QueryKey>).map((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
          ),
        )
      }
    },
    [fn, queryClient, toast, failure, keys],
  )
  return { run, pending }
}

/** Every app's data: after switching database or importing settings. */
export function useRefreshAll() {
  const queryClient = useQueryClient()
  return useCallback(async () => {
    await queryClient.resetQueries({ queryKey: ['connection'] })
    await queryClient.invalidateQueries()
  }, [queryClient])
}
