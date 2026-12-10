import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { toast } from '@/components/ui/toast'
import { APPS } from '@/lib/apps'
import type { AppPath } from '@/lib/apps'
import { hiddenAppsQueryOptions, setHiddenApps } from '@/server/apps.functions'

/**
 * Settings → Apps: which apps this profile shows (the navbar, the app
 * switcher, Alt+H / Alt+L, the swipe and the global search). Kept in the
 * profile's own database, so each profile has its own. Saved on each tick;
 * the last app shown can't be hidden.
 */
export function AppsSettings() {
  const queryClient = useQueryClient()
  const { data: hidden = [] } = useQuery(hiddenAppsQueryOptions)
  const { queryKey } = hiddenAppsQueryOptions
  const save = useMutation({
    mutationFn: (next: Array<AppPath>) =>
      setHiddenApps({ data: { hidden: next } }),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      queryClient.setQueryData(queryKey, next)
      return { previous }
    },
    onError: (error, _next, context) => {
      if (context) queryClient.setQueryData(queryKey, context.previous)
      toast.add({
        title: "Couldn't save the apps",
        description: error.message,
        type: 'error',
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
  const shownCount = APPS.length - hidden.length

  return (
    <FieldSet>
      <FieldLegend>Apps</FieldLegend>
      <FieldDescription>
        Which apps this profile shows. Each profile keeps its own.
      </FieldDescription>
      <FieldGroup className="grid grid-cols-2 gap-3">
        {APPS.map(({ path, name, icon: Icon }) => {
          const shown = !hidden.includes(path)
          const id = `app-shown-${path.slice(1)}`
          return (
            <Field key={path} orientation="horizontal">
              <Checkbox
                id={id}
                checked={shown}
                // Never hide the last one.
                disabled={shown && shownCount <= 1}
                onCheckedChange={(checked) =>
                  save.mutate(
                    checked
                      ? hidden.filter((p) => p !== path)
                      : [...hidden, path],
                  )
                }
              />
              <FieldLabel htmlFor={id} className="font-normal">
                <Icon data-icon="inline-start" />
                {name}
              </FieldLabel>
            </Field>
          )
        })}
      </FieldGroup>
    </FieldSet>
  )
}
