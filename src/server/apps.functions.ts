import { queryOptions } from '@tanstack/react-query'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { APPS } from '@/lib/apps'
import type { AppPath } from '@/lib/apps'
import { loadHiddenApps, saveHiddenApps } from './apps.server'

// The apps the profile in use hides (Settings → Apps). Per profile: kept in
// its own database, so switching profiles switches them too.

export const getHiddenApps = createServerFn({ method: 'GET' }).handler(() =>
  loadHiddenApps(),
)

export const hiddenAppsQueryOptions = queryOptions({
  queryKey: ['apps', 'hidden'],
  queryFn: () => getHiddenApps(),
})

const paths = APPS.map((app) => app.path) as [AppPath, ...Array<AppPath>]

export const setHiddenApps = createServerFn({ method: 'POST' })
  .validator(z.object({ hidden: z.array(z.enum(paths)) }))
  .handler(async ({ data }) => {
    await saveHiddenApps(data.hidden)
  })
