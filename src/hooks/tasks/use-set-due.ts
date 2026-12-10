import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format, isThisYear } from 'date-fns'

import { toast } from '@/components/ui/toast'
import { calendarQueryOptions } from '@/server/calendar.functions'
import { setTaskDue, tasksTreeQueryOptions } from '@/server/tasks.functions'

type Input = { id: number; dueAt: Date | null; title: string }

// Reschedules a task (a new due date, or none): from the "Due" menus and
// from dragging its strip on the Calendar. Shown at once in the tasks tree
// and the Calendar; a toast names the new day, with Undo.
export function useSetDue() {
  const queryClient = useQueryClient()
  const { queryKey } = tasksTreeQueryOptions
  const calendarKey = calendarQueryOptions.queryKey

  const mutation = useMutation({
    mutationFn: ({ id, dueAt }: Input & { before: Date | null }) =>
      setTaskDue({ data: { id, dueAt } }),
    onMutate: async ({ id, dueAt }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey }),
        queryClient.cancelQueries({ queryKey: calendarKey }),
      ])
      const previous = queryClient.getQueryData(queryKey)
      const previousCalendar = queryClient.getQueryData(calendarKey)
      if (previous) {
        queryClient.setQueryData(queryKey, {
          ...previous,
          tasks: previous.tasks.map((t) =>
            t.id === id ? { ...t, dueAt, remindedAt: null } : t,
          ),
        })
      }
      if (previousCalendar) {
        // No due date: off the calendar. (A task newly dated comes in with
        // the refetch.)
        queryClient.setQueryData(calendarKey, {
          ...previousCalendar,
          tasks: previousCalendar.tasks.flatMap((t) =>
            t.id !== id ? [t] : dueAt ? [{ ...t, dueAt }] : [],
          ),
        })
      }
      return { previous, previousCalendar }
    },
    onSuccess: (_data, { id, dueAt, title, before }, _context) => {
      toast.add({
        title: dueAt
          ? `Moved “${title}” to ${format(dueAt, isThisYear(dueAt) ? 'EEE d MMM' : 'EEE d MMM yyyy')}`
          : `“${title}” has no due date now`,
        type: 'success',
        actionProps: {
          children: 'Undo',
          onClick: () =>
            mutation.mutate({ id, dueAt: before, title, before: dueAt }),
        },
      })
    },
    onError: (error, _input, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKey, context.previous)
      if (context?.previousCalendar)
        queryClient.setQueryData(calendarKey, context.previousCalendar)
      toast.add({
        title: "Couldn't reschedule the task",
        description: error.message,
        type: 'error',
      })
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      ]),
  })

  /** `before`: its due date now (what Undo puts back). */
  return (
    task: { id: number; title: string; dueAt: Date | null },
    dueAt: Date | null,
  ) => {
    if ((task.dueAt?.getTime() ?? null) === (dueAt?.getTime() ?? null)) return
    mutation.mutate({
      id: task.id,
      dueAt,
      title: task.title,
      before: task.dueAt,
    })
  }
}
