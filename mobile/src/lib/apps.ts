import type { IconName } from '~/ui/primitives'

/** The apps, in the web app's navbar order (`src/lib/apps.ts`), with
 * Feather icons standing in for its lucide ones. */
export const APPS = [
  { route: 'bookmarks', name: 'Bookmarks', icon: 'bookmark' },
  { route: 'notes', name: 'Notes', icon: 'edit-3' },
  { route: 'tasks', name: 'Tasks', icon: 'check-square' },
  { route: 'calendar', name: 'Calendar', icon: 'calendar' },
  { route: 'contacts', name: 'Contacts', icon: 'users' },
  { route: 'finances', name: 'Finances', icon: 'dollar-sign' },
  { route: 'chat', name: 'Chat', icon: 'message-square' },
] as const satisfies ReadonlyArray<{
  route: string
  name: string
  icon: IconName
}>

export type AppRoute = (typeof APPS)[number]['route']
