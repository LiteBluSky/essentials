import { CheckIcon, CircleAlertIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { Spinner } from '@/components/ui/spinner'
import { MOD_LABEL } from '@/lib/shortcuts'
import type { AutosaveStatus as Status } from '@/hooks/use-autosave'

/** What an autosaving form is up to, for the bottom of its dialog:
 * "Saving…" with a spinner while it saves, "Saved" once it's done. */
export function AutosaveStatus({
  status,
  invalid = 'Not saved yet',
  compact = false,
}: {
  status: Status
  /** Shown while the values can't be saved (e.g. "Needs a name"). */
  invalid?: string
  /** Just the icon (a phone's top bar); nothing while there's nothing to say. */
  compact?: boolean
}) {
  const word = compact ? 'sr-only' : undefined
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
          <span className={word}>Saving…</span>
        </>
      )}
      {status === 'saved' && (
        <>
          <CheckIcon className="size-4 text-success" />
          <span className={word}>Saved</span>
        </>
      )}
      {status === 'invalid' && !compact && invalid}
      {status === 'error' && (
        <>
          <CircleAlertIcon className="size-4" />
          Not saved
        </>
      )}
      {status === 'idle' && !compact && 'Saves as you type'}
    </p>
  )
}

/**
 * The footer of every autosaving form (links, notes, tasks, contacts,
 * passwords, folders): what it's up to on the left, Done on the right (at
 * every width, phones too), with its Ctrl+Enter hint on desktop.
 */
export function AutosaveFooter({
  status,
  invalid,
}: {
  status: Status
  invalid?: string
}) {
  return (
    <DialogFooter className="flex-row items-center justify-between sm:justify-between">
      <AutosaveStatus status={status} invalid={invalid} />
      <Button type="submit">
        Done
        <KbdGroup className="max-lg:hidden">
          <Kbd>{MOD_LABEL}</Kbd>
          <Kbd>Enter</Kbd>
        </KbdGroup>
      </Button>
    </DialogFooter>
  )
}
