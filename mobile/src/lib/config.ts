import Constants from 'expo-constants'

const extra = Constants.expoConfig?.extra as
  { appName?: string; version?: string } | undefined

/** The display name: VITE_APP_NAME at build time (app.config.ts), like the
 * web app's `APP_NAME`. */
export const APP_NAME = extra?.appName || 'Essentials'

/** The web app's version (root package.json). */
export const APP_VERSION = extra?.version ?? '0.0.0'
