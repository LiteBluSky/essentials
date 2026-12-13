import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, use, useEffect, useMemo, useState } from 'react'
import { useColorScheme } from 'react-native'
import type { ReactNode } from 'react'

// The web app's neutral shadcn tokens (styles.css), as hex for React Native.
const light = {
  background: '#ffffff',
  foreground: '#0a0a0a',
  card: '#ffffff',
  primary: '#171717',
  primaryForeground: '#fafafa',
  secondary: '#f5f5f5',
  muted: '#f5f5f5',
  mutedForeground: '#737373',
  border: '#e5e5e5',
  input: '#e5e5e5',
  ring: '#a1a1a1',
  destructive: '#e7000b',
  warning: '#f59e0b',
  success: '#16a34a',
  overlay: 'rgba(0,0,0,0.4)',
}

const dark: typeof light = {
  background: '#0a0a0a',
  foreground: '#fafafa',
  card: '#171717',
  primary: '#e5e5e5',
  primaryForeground: '#171717',
  secondary: '#262626',
  muted: '#262626',
  mutedForeground: '#a1a1a1',
  border: '#2a2a2a',
  input: '#333333',
  ring: '#737373',
  destructive: '#ff6467',
  warning: '#fcbb00',
  success: '#22c55e',
  overlay: 'rgba(0,0,0,0.6)',
}

export type Colors = typeof light
export type ThemePref = 'light' | 'dark' | 'system'

const THEME_KEY = 'theme'

type Theme = {
  c: Colors
  dark: boolean
  pref: ThemePref
  setPref: (pref: ThemePref) => void
}

const ThemeContext = createContext<Theme | null>(null)

/** Light / Dark / System, like the web app's theme menu (per device). */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const [pref, setPrefState] = useState<ThemePref>('system')
  useEffect(() => {
    void AsyncStorage.getItem(THEME_KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark') setPrefState(saved)
    })
  }, [])
  const isDark = pref === 'system' ? system === 'dark' : pref === 'dark'
  const value = useMemo<Theme>(
    () => ({
      c: isDark ? dark : light,
      dark: isDark,
      pref,
      setPref: (next) => {
        setPrefState(next)
        void AsyncStorage.setItem(THEME_KEY, next)
      },
    }),
    [isDark, pref],
  )
  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const theme = use(ThemeContext)
  if (!theme) throw new Error('useTheme outside ThemeProvider')
  return theme
}

/** The next theme in Light → Dark → System. */
export function nextTheme(pref: ThemePref): ThemePref {
  return pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light'
}
