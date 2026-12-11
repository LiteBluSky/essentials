import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'

import { DeleteConfirm } from '@/components/delete-confirm'
import { Hint } from '@/components/hint'
import { AlertDialog, AlertDialogContent } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useCategories } from '@/hooks/finances/use-categories'
import { CATEGORY_NAME_MAX } from '@/lib/finances/categories'
import type { CustomCategory, EntryKind } from '@/lib/finances/categories'
import { categoryInput } from '@/lib/finances/schemas'
import { submitOnModEnter } from '@/lib/submit-shortcut'
import {
  createFinanceCategory,
  deleteFinanceCategory,
  financesQueryOptions,
} from '@/server/finances.functions'

/**
 * The user's own categories (on the Budgets tab), next to the fixed ones:
 * a row each with its colour and a delete, then a small form to add one.
 * Jarvis can make them too.
 */
export function CategoriesPanel() {
  const custom = useCategories()
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">
        Your categories
      </h2>
      {custom.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Add your own when the usual ones don't fit.
        </p>
      ) : (
        <ul data-nav="list" className="flex flex-col gap-1">
          {custom.map((c) => (
            <CategoryRow key={c.key} category={c} />
          ))}
        </ul>
      )}
      <NewCategoryForm />
    </div>
  )
}

function CategoryRow({ category: c }: { category: CustomCategory }) {
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState(false)
  const remove = useMutation({
    mutationFn: () => deleteFinanceCategory({ data: { id: c.id } }),
    onSuccess: async () => {
      setRemoving(false)
      await queryClient.invalidateQueries(financesQueryOptions)
      toast.add({ title: `Deleted “${c.label}”`, type: 'success' })
    },
    onError: (error) =>
      toast.add({
        title: "Couldn't delete it",
        description: error.message,
        type: 'error',
      }),
  })
  return (
    <li className="flex items-center gap-2 text-sm">
      <span
        aria-hidden
        className="size-2.5 shrink-0 rounded-full"
        style={{ background: c.color }}
      />
      <span className="min-w-0 flex-1 truncate">{c.label}</span>
      <span className="text-muted-foreground">
        {c.kind === 'income' ? 'Income' : 'Expense'}
      </span>
      <Hint label="Delete">
        <Button
          data-nav-item
          variant="destructive"
          size="icon-sm"
          aria-label={`Delete ${c.label}`}
          onClick={() => setRemoving(true)}
        >
          <Trash2Icon />
        </Button>
      </Hint>
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          {removing && (
            <DeleteConfirm
              label={c.label}
              pending={remove.isPending}
              onConfirm={() => remove.mutate()}
              description="What's in it becomes uncategorized and its budget goes."
            />
          )}
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}

function NewCategoryForm() {
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<EntryKind>('expense')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () => createFinanceCategory({ data: { kind, name } }),
    onSuccess: async (result) => {
      setName('')
      await queryClient.invalidateQueries(financesQueryOptions)
      toast.add({
        title: result.created
          ? `Added “${result.label}”`
          : `“${result.label}” is already there`,
        type: result.created ? 'success' : 'info',
      })
    },
    onError: (e) =>
      toast.add({
        title: "Couldn't add it",
        description: e.message,
        type: 'error',
      }),
  })
  const submit = () => {
    const parsed = categoryInput.safeParse({ kind, name })
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setError(null)
    if (!create.isPending) create.mutate()
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      onKeyDownCapture={submitOnModEnter(submit)}
    >
      <FieldGroup>
        <Field orientation="horizontal" data-invalid={!!error}>
          <ToggleGroup
            aria-label="Type"
            variant="outline"
            value={[kind]}
            onValueChange={(value: Array<string>) => {
              const next = value.at(-1) as EntryKind | undefined
              if (next) setKind(next)
            }}
          >
            <ToggleGroupItem value="expense">Expense</ToggleGroupItem>
            <ToggleGroupItem value="income">Income</ToggleGroupItem>
          </ToggleGroup>
          <Input
            aria-label="New category"
            autoComplete="off"
            placeholder="Holidays, Pets, Side job…"
            maxLength={CATEGORY_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!error}
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={create.isPending}>
            <PlusIcon data-icon="inline-start" />
            Add
          </Button>
        </Field>
        {error && <FieldError errors={[{ message: error }]} />}
      </FieldGroup>
    </form>
  )
}
