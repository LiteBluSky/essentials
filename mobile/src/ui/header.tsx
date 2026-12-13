import { router } from 'expo-router'
import { View } from 'react-native'

import { Button } from '~/ui/primitives'

/** The buttons at the right of every app's header (the web's header button
 * group): global search and Settings, plus the app's own. */
export function HeaderButtons({
  children,
}: {
  children?: React.ReactNode
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {children}
      <Button
        variant="ghost"
        size="icon"
        icon="search"
        accessibilityLabel="Search everything"
        onPress={() => router.push('/search')}
      />
      <Button
        variant="ghost"
        size="icon"
        icon="settings"
        accessibilityLabel="Settings"
        onPress={() => router.push('/settings')}
      />
    </View>
  )
}
