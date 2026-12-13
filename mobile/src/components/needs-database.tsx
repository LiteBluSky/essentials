import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { View } from 'react-native'
import type { ReactNode } from 'react'

import { connectionQueryOptions } from '~/lib/connection'
import { Button, Empty, Spinner } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** An app's page once a database is connected; until then, why not and a
 * way to Settings. */
export function NeedsDatabase({ children }: { children: ReactNode }) {
  const { c } = useTheme()
  const queryClient = useQueryClient()
  const connection = useQuery(connectionQueryOptions)
  if (connection.isPending) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.background }}>
        <Spinner />
      </View>
    )
  }
  const state = connection.data
  if (!state || state.state === 'none') {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <Empty
          icon="database"
          title="No database yet"
          description="Your data lives in a Turso database shared with the web app. Import the settings exported from the web app, or add the database by hand."
        >
          <Button icon="settings" onPress={() => router.push('/settings')}>
            Open Settings
          </Button>
        </Empty>
      </View>
    )
  }
  if (state.state === 'error') {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <Empty
          icon="wifi-off"
          title={`Can't reach ${state.name}`}
          description={state.message}
        >
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              variant="outline"
              icon="refresh-cw"
              onPress={() =>
                void queryClient.resetQueries({ queryKey: ['connection'] })
              }
            >
              Try again
            </Button>
            <Button icon="settings" onPress={() => router.push('/settings')}>
              Settings
            </Button>
          </View>
        </Empty>
      </View>
    )
  }
  return <>{children}</>
}

/** Whether the data queries can run (the database is connected). */
export function useConnected() {
  const connection = useQuery(connectionQueryOptions)
  return connection.data?.state === 'ready'
}
