import '~/polyfills'

import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from '@tanstack/react-query'
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationTheme,
} from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { MenuProvider, ToastProvider } from '~/ui/overlays'
import { ThemeProvider, useTheme } from '~/ui/theme'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
})

export default function RootLayout() {
  // Refetch when the app comes back to the front (the web app does on
  // window focus), so what changed on another device shows up.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) =>
      focusManager.setFocused(state === 'active'),
    )
    return () => sub.remove()
  }, [])

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <Shell />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}

function Shell() {
  const { c, dark } = useTheme()
  const base = dark ? DarkTheme : DefaultTheme
  return (
    <NavigationTheme
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: c.background,
          card: c.background,
          text: c.foreground,
          border: c.border,
          primary: c.foreground,
        },
      }}
    >
      <ToastProvider>
        <MenuProvider>
          <StatusBar style={dark ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerShadowVisible: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="settings" options={{ title: 'Settings' }} />
            <Stack.Screen name="search" options={{ title: 'Search' }} />
            <Stack.Screen name="history" options={{ title: 'History' }} />
            <Stack.Screen name="note/[id]" options={{ title: '' }} />
          </Stack>
        </MenuProvider>
      </ToastProvider>
    </NavigationTheme>
  )
}
