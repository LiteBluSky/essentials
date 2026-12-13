import type { ExpoConfig } from 'expo/config'

import rootPackage from '../package.json'

// The display name is configurable like the web app's (VITE_APP_NAME), read
// at build time; the version is the web app's, so the APK and the server
// that share a database are released together.
const name = process.env.VITE_APP_NAME || 'Essentials'

// Android only installs an update with a higher versionCode: 2.22.1 is 22201.
const [major, minor, patch] = rootPackage.version.split('.').map(Number)
const versionCode = major * 10000 + minor * 100 + patch

const config: ExpoConfig = {
  name,
  slug: 'essentials-mobile',
  version: rootPackage.version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'essentials',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'app.essentials.mobile',
    versionCode,
    adaptiveIcon: {
      backgroundColor: '#ffffff',
      foregroundImage: './assets/images/adaptive-icon.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    './plugins/with-release-signing',
    'expo-router',
    'expo-secure-store',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#ffffff',
        image: './assets/images/icon.png',
        imageWidth: 96,
        dark: { backgroundColor: '#0a0a0a' },
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appName: name, version: rootPackage.version },
}

export default config
