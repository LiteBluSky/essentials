import * as React from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog as DesktopDialog,
  DialogContent as DesktopDialogContent,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerSwipeHandle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

export {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** Phones (below `lg`): dialogs are drawers from the bottom. */
const PHONE_QUERY = '(width < 64rem)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function usePhone() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  )
}

const PhoneContext = React.createContext(false)

type DialogProps = Pick<
  DialogPrimitive.Root.Props,
  'open' | 'defaultOpen' | 'children' | 'onOpenChangeComplete'
> & {
  onOpenChange?: (open: boolean) => void
}

/**
 * A dialog on desktop, a shadcn `Drawer` on phones: it rises from the
 * bottom, at most 75% of the screen high, so the page above it can be
 * tapped to close it (or swipe it down). Title, Description and Close are
 * Base UI's dialog parts in both, so the usual `DialogHeader` /
 * `DialogTitle` / `DialogFooter` / `DialogClose` go inside either.
 * Command palettes keep `ui/dialog` (at the top, over the keyboard).
 */
export function Dialog(props: DialogProps) {
  const phone = usePhone()
  return (
    <PhoneContext.Provider value={phone}>
      {phone ? <Drawer {...props} /> : <DesktopDialog {...props} />}
    </PhoneContext.Provider>
  )
}

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: Omit<DialogPrimitive.Popup.Props, 'render' | 'className' | 'style'> & {
  className?: string
  showCloseButton?: boolean
}) {
  const phone = React.useContext(PhoneContext)
  if (!phone) {
    return (
      <DesktopDialogContent
        className={className}
        showCloseButton={showCloseButton}
        {...props}
      >
        {children}
      </DesktopDialogContent>
    )
  }
  return (
    <DrawerContent className="max-h-[75dvh]" {...props}>
      <DrawerSwipeHandle className="pt-2" />
      <div
        data-slot="drawer-body"
        className={cn(
          'grid min-h-0 flex-1 gap-4 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]',
          className,
          // The dialog's desktop sizes don't apply: full width, the
          // drawer's height.
          'max-h-none w-full max-w-none sm:max-w-none',
        )}
      >
        {children}
      </div>
      {showCloseButton && (
        <DialogPrimitive.Close
          data-slot="dialog-close"
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-2 right-2 z-10"
            />
          }
        >
          <XIcon />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      )}
    </DrawerContent>
  )
}
