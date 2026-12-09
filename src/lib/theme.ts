export type Theme = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'theme'

// Runs inline in <head> before first paint so there's no light/dark flash.
// Also follows OS changes while the stored choice is "system" (or unset).
/**
 * The browser's own bars (the phone's status bar, an installed app's title
 * bar) in the page's colour: white, or the dark theme's #0a0a0a. Kept in
 * its own meta tag, outside the router's head, so navigating doesn't put
 * it back. THEME_SCRIPT does the same before first paint: keep them alike.
 */
export function applyThemeColor(dark: boolean) {
  let meta = document.querySelector('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    document.head.appendChild(meta)
  }
  meta.setAttribute('content', dark ? '#0a0a0a' : '#ffffff')
}

export const THEME_SCRIPT = `(() => {
  const key = ${JSON.stringify(THEME_STORAGE_KEY)}
  const mq = matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    let theme = 'system'
    try { theme = localStorage.getItem(key) || 'system' } catch {}
    const dark = theme === 'dark' || (theme === 'system' && mq.matches)
    document.documentElement.classList.toggle('dark', dark)
    let meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'theme-color')
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', dark ? '#0a0a0a' : '#ffffff')
  }
  apply()
  mq.addEventListener('change', apply)
})()`

export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Storage unavailable — fall through to system.
  }
  return 'system'
}

export function setTheme(theme: Theme) {
  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore — the choice just won't persist.
  }
  const dark =
    theme === 'dark' ||
    (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  applyThemeColor(dark)
}

const THEME_ORDER: Array<Theme> = ['light', 'dark', 'system']

/** The theme after this one (Shift+T): light → dark → system → light. */
export function nextTheme(theme: Theme): Theme {
  return THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length]
}
