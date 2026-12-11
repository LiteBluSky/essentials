import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { customCategories } from '@/lib/finances/categories'
import { financesQueryOptions } from '@/server/finances.functions'

/** The user's own categories, from the Finances data (pass them to the
 * helpers in `lib/finances/categories.ts`). */
export function useCategories() {
  const { data } = useSuspenseQuery(financesQueryOptions)
  return useMemo(() => customCategories(data.categories), [data.categories])
}
