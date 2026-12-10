import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { APPS } from '@/lib/apps'
import { hiddenAppsQueryOptions } from '@/server/apps.functions'

/** `APPS` without the ones this profile hides (Settings → Apps), in order:
 * what the navbar, the app switcher, Alt+H / Alt+L and the swipe go
 * through. Prefetched by the root route, so the server render matches. */
export function useVisibleApps() {
  const { data: hidden } = useQuery(hiddenAppsQueryOptions)
  return useMemo(() => {
    if (!hidden?.length) return APPS
    const shown = APPS.filter((app) => !hidden.includes(app.path))
    return shown.length ? shown : APPS
  }, [hidden])
}
