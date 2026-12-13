import { router, useFocusEffect } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useCallback, useEffect, useRef } from 'react'
import { Linking } from 'react-native'

import { onTarget, requestOpen, takeTarget } from '@/lib/global-search'
import type { SearchApp, SearchTarget } from '@/lib/global-search'

/** Opens an item / reveals a folder in its app (the web's `requestOpen` +
 * navigate): the target is stored, the app's tab shown, and its screen
 * takes it with `useOpenTarget`. */
export function openTarget(target: SearchTarget) {
  requestOpen(target)
  router.navigate(`/${target.app}`)
}

/** On an app's screen: handles a target meant for it, whether the screen
 * was already open or opens for it. */
export function useOpenTarget(
  app: SearchApp,
  handle: (target: SearchTarget) => void,
  ready: boolean,
) {
  const latest = useRef(handle)
  useEffect(() => {
    latest.current = handle
  })
  const take = useCallback(() => {
    if (!ready) return
    const target = takeTarget(app)
    if (target) latest.current(target)
  }, [app, ready])
  useEffect(() => onTarget(take), [take])
  useFocusEffect(take)
}

/** A link: in the browser (bookmarks open straight away, like the web's new
 * tab). */
export async function openUrl(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url)
  } catch {
    await Linking.openURL(url)
  }
}
