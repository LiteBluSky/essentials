import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { useEffect } from 'react'

import { AppSwitcher } from '@/components/app-switcher'
import { AssistantSidebar } from '@/components/assistant-sidebar'
import { PhoneAssistant } from '@/components/assistant-box'
import { JarvisActivity } from '@/components/jarvis-activity'
import { SpeakingIndicator } from '@/components/speaking-indicator'
import { ProfileSwitcher } from '@/components/profile-switcher'
import { SwipeApps } from '@/components/swipe-apps'
import { ToastEscape, ToastUndo } from '@/components/toast-escape'
import { Toaster } from '@/components/ui/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppTransitions } from '@/hooks/use-app-switch'
import { useKeyboardVars } from '@/hooks/use-keyboard-inset'
import { registerServiceWorker } from '@/hooks/use-install-app'
import { APP_NAME } from '@/lib/config'
import { THEME_SCRIPT, applyThemeColor } from '@/lib/theme'
import { useJarvis } from '@/stores/jarvis'
import { useUi } from '@/stores/ui'
import TanStackQueryDevtools from '../integrations/tanstack-query/devtools'

import appCss from '../styles.css?url'
import { VimKeys } from '@/components/vim-keys'
import { useRecents } from '@/stores/recents'
import { hiddenAppsQueryOptions } from '@/server/apps.functions'

import type { QueryClient } from '@tanstack/react-query'

interface MyRouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
  // The apps this profile hides: the navbar renders right on the server.
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(hiddenAppsQueryOptions),
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        // viewport-fit=cover: an installed app may draw under the phone's
        // bars; the page, the dock and the sheets keep clear of them with
        // the safe-area insets (styles.css).
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        title: APP_NAME,
      },
      // Installed app (PWA): see manifest[.]webmanifest.ts and public/sw.js.
      // theme-color follows the theme (applyThemeColor in lib/theme.ts).
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: APP_NAME },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  useEffect(registerServiceWorker, [])

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Apply the saved/OS theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Toaster>
          {/* Every Hint (shadcn tooltip) shares one delay; moving between
              neighbouring buttons shows the next one at once. */}
          <TooltipProvider delay={400}>
            {children}
            <AppSwitcher />
            <ProfileSwitcher />
            <ToastEscape />
            <ToastUndo />
            <VimKeys />
            <SwipeApps />
            <JarvisActivity />
            <SpeakingIndicator />
            {/* One Jarvis panel for the whole app (desktop): it never
                unmounts when switching apps. */}
            <AssistantSidebar />
            {/* And one Ask Jarvis field on phones, for the same reason. */}
            <PhoneAssistant />
            <AppShell />
          </TooltipProvider>
        </Toaster>
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}

/** What runs once for the whole app, in the browser: the client stores
 * read back what they kept, and app changes slide / preload. */
function AppShell() {
  useEffect(() => {
    void useJarvis.persist.rehydrate()
    void useUi.persist.rehydrate()
    void useRecents.persist.rehydrate()
    // The theme-color tag is the head script's, outside React: put it back
    // if React ever re-rendered the head.
    applyThemeColor(document.documentElement.classList.contains('dark'))
  }, [])
  useAppTransitions()
  useKeyboardVars()
  return null
}
