import { Tabs } from 'expo-router/tabs'

import { APPS } from '~/lib/apps'
import { HeaderButtons } from '~/ui/header'
import { Icon } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** One tab per app (the web app's navbar). */
export default function TabsLayout() {
  const { c } = useTheme()
  return (
    <Tabs
      screenOptions={{
        headerShadowVisible: false,
        headerRight: () => <HeaderButtons />,
        tabBarShowLabel: false,
        tabBarActiveTintColor: c.foreground,
        tabBarInactiveTintColor: c.mutedForeground,
        tabBarStyle: { backgroundColor: c.background, borderTopColor: c.border },
      }}
    >
      {APPS.map((app) => (
        <Tabs.Screen
          key={app.route}
          name={app.route}
          options={{
            title: app.name,
            tabBarAccessibilityLabel: app.name,
            tabBarIcon: ({ color }) => (
              <Icon name={app.icon} size={22} color={color as string} />
            ),
          }}
        />
      ))}
    </Tabs>
  )
}
