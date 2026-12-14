import { Link, useLocation } from '@tanstack/react-router'
import { useRef } from 'react'
import { MicIcon } from 'lucide-react'

import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { toast } from '@/components/ui/toast'
import { overlayOpen } from '@/components/app-switcher'
import { APPS } from '@/lib/apps'
import { openGlobalSearch } from '@/lib/global-search'
import { useVisibleApps } from '@/hooks/use-visible-apps'
import { MicLockHint } from '@/components/dictate-button'
import { pressMic, tapMic, useMicAvailable, useMicPress } from '@/lib/mic'

/** The app on screen (its `APPS` entry), from the URL. */
export function useCurrentApp() {
  const pathname = useLocation({ select: (l) => l.pathname })
  return APPS.find((app) => pathname.startsWith(app.path)) ?? null
}

// Switches between the bundled apps (also Alt+H / Alt+L, and `f`): in the
// header from `lg` up, one icon per app, the current one highlighted, its
// name in a tooltip on hover (and as the accessible name). On phones the
// header has none: the apps are `PhoneNav`, at the bottom of the screen.
export function AppNav() {
  const current = useCurrentApp()?.path ?? null
  const apps = useVisibleApps()

  return (
    <TooltipProvider>
      <nav aria-label="Apps" className="flex gap-1 max-lg:hidden">
        {apps.map(({ path, name, icon: Icon }) => {
          const active = path === current
          return (
            <Tooltip key={path}>
              <TooltipTrigger
                render={
                  <Button
                    variant={active ? 'secondary' : 'ghost'}
                    size="icon"
                    nativeButton={false}
                    aria-label={name}
                    aria-current={active ? 'page' : undefined}
                    render={<Link to={path} />}
                  />
                }
              >
                <Icon />
              </TooltipTrigger>
              <TooltipContent side="bottom">{name}</TooltipContent>
            </Tooltip>
          )
        })}
      </nav>
    </TooltipProvider>
  )
}

/**
 * Phones (below `lg`): the apps as a row of icons at the bottom of the
 * screen, under the Ask Jarvis field (in `MobileDock`), in `APPS` order,
 * the current one highlighted. In the middle a big round mic (the primary
 * colour, so inverted) works the Jarvis mic on screen (the field's, or
 * Chat's box on Chat) like that mic itself: a tap opens its full-screen
 * overlay, a hold records until let go and then sends (`pressMic`); only
 * there when a mic is (Jarvis on and the browser can listen). A swipe up
 * on either side of the mic (not on it: a hold slid up locks it) opens the
 * global search (`useSwipeUp`).
 */
export function PhoneNav() {
  const current = useCurrentApp()?.path ?? null
  // The shown apps in `APPS` order (the order Alt+H / Alt+L and the swipe
  // go through), half either side of the mic.
  const apps = useVisibleApps()
  const left = apps.slice(0, Math.ceil(apps.length / 2))
  const right = apps.slice(left.length)
  const mic = useMicAvailable()
  const hold = useMicPress()
  const noMic = () => toast.add({ title: 'No microphone here', type: 'error' })

  return (
    <nav
      aria-label="Apps"
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 not-first:pt-2 lg:hidden"
    >
      <PhoneNavSide apps={left} current={current} />
      {mic ? (
        <Hint label="Talk to Jarvis" side="top">
          <Button
            size="icon"
            aria-label="Talk to Jarvis"
            className="size-12 touch-none rounded-full shadow-md select-none [-webkit-touch-callout:none] [&_svg:not([class*='size-'])]:size-6"
            onPointerDown={(e) => {
              if (e.button !== 0) return
              // Keep the focus where it is (and a phone's keyboard).
              e.preventDefault()
              const release = pressMic()
              if (release === false) noMic()
              hold.begin(e, release || null)
            }}
            onPointerMove={hold.move}
            onPointerUp={hold.letGo}
            onPointerCancel={hold.letGo}
            // A long press would open the phone's context menu.
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              // Pointer presses are handled above; this is Enter / Space.
              if (e.detail === 0 && !tapMic()) noMic()
            }}
          >
            <MicIcon />
          </Button>
        </Hint>
      ) : (
        <span />
      )}
      <PhoneNavSide apps={right} current={current} />
      {/* A portal: over the mic while it's held. */}
      <MicLockHint hold={hold.held} />
    </nav>
  )
}

/** How far up (px), how fast (ms) and how much more up than sideways a
 * swipe on the bar must go to open the global search. */
const SWIPE_UP = 40
const SWIPE_MS = 700
const UPWARDS = 1.5

/**
 * A quick swipe up from the bar opens the global search (the page on
 * screen opens it: `openGlobalSearch`). Touch only; the bar doesn't scroll
 * the page under it (`touch-none`), so the swipe isn't eaten by a scroll.
 * Taps still go to the app buttons; a sideways swipe still switches app.
 */
/**
 * iOS only raises the keyboard for a field focused during the touch
 * itself, and the search's field isn't there yet: focus a stand-in field
 * now, so the keyboard comes up and stays as the focus moves to the real
 * one; then drop it.
 */
function holdKeyboard() {
  const input = document.createElement('input')
  input.setAttribute('aria-hidden', 'true')
  input.tabIndex = -1
  input.style.cssText =
    'position:fixed;bottom:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none'
  document.body.append(input)
  input.focus({ preventScroll: true })
  setTimeout(() => input.remove(), 1000)
}

function useSwipeUp() {
  const start = useRef<{ x: number; y: number; at: number } | null>(null)
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const touch = e.touches[0]
      start.current =
        e.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY, at: e.timeStamp }
          : null
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const from = start.current
      start.current = null
      if (!from || e.changedTouches.length !== 1) return
      const touch = e.changedTouches[0]
      const dx = touch.clientX - from.x
      const dy = from.y - touch.clientY
      if (
        dy < SWIPE_UP ||
        dy < UPWARDS * Math.abs(dx) ||
        e.timeStamp - from.at > SWIPE_MS ||
        overlayOpen()
      ) {
        return
      }
      e.preventDefault() // No click on the button the swipe started on.
      holdKeyboard()
      openGlobalSearch()
    },
    onTouchCancel: () => {
      start.current = null
    },
  }
}

function PhoneNavSide({
  apps,
  current,
}: {
  apps: ReadonlyArray<(typeof APPS)[number]>
  current: string | null
}) {
  const swipe = useSwipeUp()
  return (
    <div className="flex min-w-0 touch-none justify-around" {...swipe}>
      {apps.map(({ path, name, icon: Icon }) => {
        const active = path === current
        return (
          // Phones only, so no hint (there's no hover): the name is its
          // label. A finger-sized target, a size smaller on narrow phones.
          <Button
            key={path}
            variant={active ? 'secondary' : 'ghost'}
            size="icon"
            className="size-9 active:bg-muted max-[22rem]:size-8"
            nativeButton={false}
            aria-label={name}
            aria-current={active ? 'page' : undefined}
            render={<Link to={path} />}
          >
            <Icon />
          </Button>
        )
      })}
    </div>
  )
}
