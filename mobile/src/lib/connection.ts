import { queryOptions } from '@tanstack/react-query'

import { connectRemote, setActive, setRemotes } from '~/db'
import { loadActiveId, loadDatabases } from '~/lib/settings-store'

export type Connection =
  | { state: 'none' }
  | { state: 'ready'; id: number; name: string }
  | { state: 'error'; id: number; name: string; message: string }

/** Connects to the database picked in Settings (on start, and after
 * Settings changes it). The data queries wait for it. */
async function connect(): Promise<Connection> {
  const databases = await loadDatabases()
  setRemotes(databases)
  const activeId = await loadActiveId()
  const source = databases.find((d) => d.id === activeId)
  if (!source) {
    setActive(null, { id: null, name: 'None' })
    return { state: 'none' }
  }
  try {
    setActive(await connectRemote(source.url, source.authToken), {
      id: source.id,
      name: source.name,
    })
    return { state: 'ready', id: source.id, name: source.name }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    setActive(null, {
      id: null,
      name: 'None',
      startupError: { name: source.name, message },
    })
    return { state: 'error', id: source.id, name: source.name, message }
  }
}

export const connectionQueryOptions = queryOptions({
  queryKey: ['connection'],
  queryFn: connect,
  staleTime: Infinity,
  retry: false,
})
