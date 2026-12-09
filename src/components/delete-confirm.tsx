import { ShortcutKey } from '@/components/shortcut-key'
import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import { useConfirmKey } from '@/hooks/use-confirm-key'

/**
 * An `AlertDialogContent`'s body for deleting one thing that has no bin
 * (Calendar strips, Finances entries, savings…): "Delete “X”?", "This
 * can’t be undone.", Cancel / Delete. `d` confirms, so `d` `d` deletes —
 * the same as the tree apps' confirmations.
 */
export function DeleteConfirm({
  label,
  pending,
  onConfirm,
  description,
}: {
  label: string
  pending: boolean
  onConfirm: () => void
  /** Said before "This can’t be undone." */
  description?: string
}) {
  useConfirmKey(() => {
    if (!pending) onConfirm()
  })
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          Delete {label ? `“${label}”` : 'this'}?
        </AlertDialogTitle>
        <AlertDialogDescription>
          {description ? `${description} ` : ''}This can’t be undone.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending && <Spinner data-icon="inline-start" />}
          Delete
          <ShortcutKey id="global.confirm" className="max-lg:hidden" />
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
