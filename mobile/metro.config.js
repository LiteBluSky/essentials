// @ts-check
const path = require('node:path')

const { getDefaultConfig } = require('expo/metro-config')

const app = __dirname
const repo = path.resolve(app, '..')
const shared = path.join(repo, 'src')

const config = getDefaultConfig(app)

// The web app's code (../src) is bundled as is.
config.watchFolders = [...(config.watchFolders ?? []), shared]

/** Imports swapped for the phone's own version, by name. Keep in step with
 * `paths` in tsconfig.json. */
const MODULES = {
  // The database: the phone's (remote only, plain-JS client).
  '@/db': path.join(app, 'src', 'db.ts'),
  // Server functions run in-process.
  '@tanstack/react-start': path.join(app, 'src', 'shims', 'react-start.ts'),
  'node:crypto': path.join(app, 'src', 'shims', 'node-crypto.ts'),
  // Anthropic over plain fetch (no streaming on the phone).
  '@anthropic-ai/sdk': path.join(app, 'src', 'shims', 'anthropic-sdk.ts'),
}

/** Shared files swapped for the phone's own version wherever they're
 * imported from (they're imported relatively inside src/server). */
const FILES = {
  [path.join(shared, 'server', 'settings.server.ts')]: path.join(
    app,
    'src',
    'server',
    'settings.server.ts',
  ),
}

/** A file inside the app, to resolve packages from: the shared code must use
 * the app's copies (one React, one drizzle), never the web app's
 * node_modules next to it. */
const appOrigin = path.join(app, 'src', 'index.ts')

/** @type {NonNullable<typeof config.resolver.resolveRequest>} */
function resolve(context, moduleName, platform) {
  const swapped = MODULES[/** @type {keyof typeof MODULES} */ (moduleName)]
  if (swapped) return { type: 'sourceFile', filePath: swapped }
  if (moduleName.startsWith('@/')) {
    return context.resolveRequest(
      context,
      path.join(shared, moduleName.slice(2)),
      platform,
    )
  }
  if (moduleName.startsWith('~/')) {
    return context.resolveRequest(
      context,
      path.join(app, 'src', moduleName.slice(2)),
      platform,
    )
  }
  const isPackage = !moduleName.startsWith('.') && !path.isAbsolute(moduleName)
  if (isPackage && context.originModulePath.startsWith(shared + path.sep)) {
    return context.resolveRequest(
      { ...context, originModulePath: appOrigin },
      moduleName,
      platform,
    )
  }
  return context.resolveRequest(context, moduleName, platform)
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolution = resolve(context, moduleName, platform)
  if (resolution.type === 'sourceFile') {
    const file = FILES[path.normalize(resolution.filePath)]
    if (file) return { type: 'sourceFile', filePath: file }
  }
  return resolution
}

module.exports = config
