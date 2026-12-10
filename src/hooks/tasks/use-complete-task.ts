import { useMutation, useQueryClient } from '@tanstack/react-query'

import { toast } from '@/components/ui/toast'
import type { CompleteInput } from '@/lib/tasks/schemas'
import { calendarQueryOptions } from '@/server/calendar.functions'
import { completeTask, tasksTreeQueryOptions } from '@/server/tasks.functions'

// Ticks a task off (or reopens it), applied to the cache straight away
// (the tasks tree and the Calendar's strips alike). Returns `toggle(id)`,
// which flips the task's current state and returns whether it's now done
// (null when the task isn't known).
export function useCompleteTask() {
  const queryClient = useQueryClient()
  const { queryKey } = tasksTreeQueryOptions
  const calendarKey = calendarQueryOptions.queryKey

  const mutation = useMutation({
    mutationFn: (input: CompleteInput & { title: string }) =>
      completeTask({ data: { id: input.id, done: input.done } }),
    onMutate: async ({ id, done }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey }),
        queryClient.cancelQueries({ queryKey: calendarKey }),
      ])
      const previous = queryClient.getQueryData(queryKey)
      const previousCalendar = queryClient.getQueryData(calendarKey)
      const completedAt = done ? new Date() : null
      if (previous) {
        queryClient.setQueryData(queryKey, {
          ...previous,
          tasks: previous.tasks.map((t) =>
            t.id === id ? { ...t, completedAt } : t,
          ),
        })
      }
      if (previousCalendar) {
        queryClient.setQueryData(calendarKey, {
          ...previousCalendar,
          tasks: previousCalendar.tasks.map((t) =>
            t.id === id ? { ...t, completedAt } : t,
          ),
        })
      }
      return { previous, previousCalendar }
    },
    onSuccess: (_data, { id, done, title }) => {
      toast.add({
        title: done ? `Completed “${title}”` : `Reopened “${title}”`,
        type: 'success',
        actionProps: {
          children: 'Undo',
          onClick: () => mutation.mutate({ id, done: !done, title }),
        },
      })
    },
    onError: (error, _input, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKey, context.previous)
      if (context?.previousCalendar)
        queryClient.setQueryData(calendarKey, context.previousCalendar)
      toast.add({
        title: "Couldn't update the task",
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

  return (id: number): boolean | null => {
    // The tree when it's loaded, else the Calendar's copy (its strips).
    const task =
      queryClient.getQueryData(queryKey)?.tasks.find((t) => t.id === id) ??
      queryClient.getQueryData(calendarKey)?.tasks.find((t) => t.id === id)
    if (!task) return null
    const done = task.completedAt === null
    mutation.mutate({ id, done, title: task.title })
    return done
  }
}
