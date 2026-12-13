// Signs release builds with the keystore named by environment variables, so
// the key never lives in the repo (CI passes it as secrets):
//   ANDROID_KEYSTORE_PATH      the .jks file
//   ANDROID_KEYSTORE_PASSWORD  its password
//   ANDROID_KEY_ALIAS          the key's alias
//   ANDROID_KEY_PASSWORD       the key's password (defaults to the store's)
// Without them a release build is signed with the debug key (fine to
// sideload, but each machine's debug key differs, so an update built
// elsewhere won't install over it).
const { withAppBuildGradle } = require('expo/config-plugins')

const MARK = '// essentials: release signing'

const SIGNING = `
        release {
            ${MARK}
            if (System.getenv('ANDROID_KEYSTORE_PATH')) {
                storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ANDROID_KEY_ALIAS')
                keyPassword System.getenv('ANDROID_KEY_PASSWORD') ?: System.getenv('ANDROID_KEYSTORE_PASSWORD')
            } else {
                storeFile file('debug.keystore')
                storePassword 'android'
                keyAlias 'androiddebugkey'
                keyPassword 'android'
            }
        }`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let gradle = mod.modResults.contents
    if (gradle.includes(MARK)) return mod
    // Add a release signing config next to the debug one…
    gradle = gradle.replace(
      /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/,
      (match) => `${match}${SIGNING}`,
    )
    // …and have the release build type use it.
    gradle = gradle.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release',
    )
    if (!gradle.includes(MARK) || !gradle.includes('signingConfig signingConfigs.release')) {
      throw new Error("with-release-signing: app/build.gradle didn't look as expected")
    }
    mod.modResults.contents = gradle
    return mod
  })
}
