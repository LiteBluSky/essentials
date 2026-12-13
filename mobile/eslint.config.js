// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    // The repo writes Array<T> (the root's TanStack config).
    rules: { '@typescript-eslint/array-type': 'off' },
  },
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'src/migrations.gen.ts'],
  },
])
