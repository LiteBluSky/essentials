import { ImageOffIcon } from 'lucide-react'
import { useState } from 'react'

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/responsive-dialog'

/** A picture in a rendered note: at most half a screen high, full size in a
 * dialog on a click (one inside a link just follows it). A stored one comes
 * from this app; one on the web from its site, which isn't told where it's
 * shown. One that's gone shows its name. */
export function NoteImage({ src, alt }: { src?: string; alt?: string }) {
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const name = alt?.trim() || 'Image'

  if (!src || failed === src) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-dashed px-2 py-1 text-sm text-muted-foreground">
        <ImageOffIcon className="size-4 shrink-0" />
        {name} (not available)
      </span>
    )
  }
  return (
    <>
      <img
        src={src}
        alt={alt ?? ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        role="button"
        tabIndex={0}
        aria-label={`${name}: show full size`}
        onError={() => setFailed(src)}
        onClick={(e) => {
          if (!e.currentTarget.closest('a')) setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.currentTarget.closest('a')) return
          e.preventDefault()
          setOpen(true)
        }}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[min(1600px,calc(100vw-2rem))]">
          <DialogHeader className="pr-8">
            <DialogTitle className="truncate">{name}</DialogTitle>
          </DialogHeader>
          <img
            src={src}
            alt={alt ?? ''}
            referrerPolicy="no-referrer"
            className="mx-auto h-auto max-w-full rounded-md"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
