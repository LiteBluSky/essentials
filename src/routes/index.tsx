import { createFileRoute, redirect } from '@tanstack/react-router'

import { APPS } from '@/lib/apps'
import type { AppPath } from '@/lib/apps'
import { hiddenAppsQueryOptions } from '@/server/apps.functions'

// No page of its own: open the first app this profile shows.
export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    const hidden = await context.queryClient
      .ensureQueryData(hiddenAppsQueryOptions)
      .catch((): Array<AppPath> => [])
    const first = APPS.find((app) => !hidden.includes(app.path)) ?? APPS[0]
    throw redirect({ to: first.path })
  },
})
