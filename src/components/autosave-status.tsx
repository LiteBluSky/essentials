import { CheckIcon, CircleAlertIcon } from 'lucide-react'

import { Spinner } from '@/components/ui/spinner'
import type { AutosaveStatus as Status } from '@/hooks/use-autosave'

/** What an autosaving form is up to, for the bottom of its dialog:
 * "Saving…" with a spinner while it saves, "Saved" once it's done. */
export function AutosaveStatus({
  status,
  invalid = 'Not saved yet',
}: {
  status: Status
  /** Shown while the values can't be saved (e.g. "Needs a name"). */
  invalid?: string
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      data-status={status}
      className="flex items-center gap-1.5 text-sm text-muted-foreground data-[status=error]:text-destructive"
    >
      {(status === 'pending' || status === 'saving') && (
        <>
          <Spinner />
          Saving…
        </>
      )}
      {status === 'saved' && (
        <>
          <CheckIcon className="size-4 text-success" />
          Saved
        </>
      )}
      {status === 'invalid' && invalid}
      {status === 'error' && (
        <>
          <CircleAlertIcon className="size-4" />
          Not saved
        </>
      )}
      {status === 'idle' && 'Saves as you type'}
    </p>
  )
}
