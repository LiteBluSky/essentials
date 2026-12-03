import { Link, useLocation } from '@tanstack/react-router'

import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { APPS } from '@/lib/apps'
import { cn } from '@/lib/utils'

function useCurrentApp() {
  const pathname = useLocation({ select: (l) => l.pathname })
  return APPS.find((app) => pathname.startsWith(app.path))?.path ?? null
}

// Switches between the bundled apps (also Alt+H / Alt+L, and `f`): in the
// header from `lg` up, one icon per app, the current one highlighted, its
// name in a tooltip on hover (and as the accessible name). On phones the
// header has none: the apps are `PhoneNav`, at the bottom of the screen.
export function AppNav() {
  const current = useCurrentApp()

  return (
    <TooltipProvider>
      <nav aria-label="Apps" className="flex gap-1 max-lg:hidden">
        {APPS.map(({ path, name, icon: Icon }) => {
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

// Phones: Tasks in the middle, the other apps (in `APPS` order) split
// either side of it.
const CENTRE = APPS.find((app) => app.path === '/tasks')!
const OTHERS = APPS.filter((app) => app !== CENTRE)
const LEFT = OTHERS.slice(0, Math.ceil(OTHERS.length / 2))
const RIGHT = OTHERS.slice(LEFT.length)

/**
 * Phones (below `lg`): the apps as a row of icons at the bottom of the
 * screen, under the Ask Jarvis field (in `MobileDock`). Tasks sits in the
 * middle, bigger, a filled circle (the primary colour, so inverted); the
 * others are icon buttons like the header's, the current one highlighted.
 */
export function PhoneNav() {
  const current = useCurrentApp()
  const centreActive = current === CENTRE.path
  const CentreIcon = CENTRE.icon

  return (
    <nav
      aria-label="Apps"
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 not-first:pt-2 lg:hidden"
    >
      <PhoneNavSide apps={LEFT} current={current} />
      <Hint label={CENTRE.name} side="top">
        <Button
          size="icon"
          nativeButton={false}
          aria-label={CENTRE.name}
          aria-current={centreActive ? 'page' : undefined}
          className={cn(
            "size-12 rounded-full shadow-md [&_svg:not([class*='size-'])]:size-6",
            centreActive && 'ring-4 ring-primary/25',
          )}
          render={<Link to={CENTRE.path} />}
        >
          <CentreIcon />
        </Button>
      </Hint>
      <PhoneNavSide apps={RIGHT} current={current} />
    </nav>
  )
}

function PhoneNavSide({
  apps,
  current,
}: {
  apps: typeof OTHERS
  current: string | null
}) {
  return (
    <div className="flex min-w-0 justify-around">
      {apps.map(({ path, name, icon: Icon }) => {
        const active = path === current
        return (
          <Hint key={path} label={name} side="top">
            <Button
              variant={active ? 'secondary' : 'ghost'}
              size="icon"
              nativeButton={false}
              aria-label={name}
              aria-current={active ? 'page' : undefined}
              render={<Link to={path} />}
            >
              <Icon />
            </Button>
          </Hint>
        )
      })}
    </div>
  )
}
