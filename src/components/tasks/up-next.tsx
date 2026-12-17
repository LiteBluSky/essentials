import { RowContextMenu } from '@/components/row-context-menu'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Progress } from '@/components/ui/progress'
import type { Task } from '@/db/schema'
import { UP_NEXT_KEYS, upNextDayLabel } from '@/lib/tasks/tree'
import type { UpNext as UpNextList } from '@/lib/tasks/tree'
import type { OpenEditor } from './editor'
import {
  TaskAge,
  TaskCheck,
  TaskMenu,
  TaskMenuItems,
  TaskTitle,
} from './task-tree'

type ListProps = {
  tasks: Array<Task>
  onEdit: OpenEditor
  onComplete: (taskId: number) => void
}

// "Up next" above the search: one day's open tasks (`upNext`), today's or
// else the next day that has any; the first 9 have keys 1-9. Today's also
// shows how much of the day is done: a count and a bar, with what was
// ticked off today listed after (struck through). Only after hydration:
// the day is the browser's.
export function UpNext({
  next,
  ...props
}: Omit<ListProps, 'tasks'> & { next: UpNextList | null }) {
  if (!next) return null
  const done = next.done.length
  const total = next.tasks.length + done
  return (
    <QuickList
      id="up-next"
      title={`Up next · ${upNextDayLabel(next.day)}`}
      progress={
        done > 0 ? (
          <Progress
            value={(done / total) * 100}
            aria-label={`${done} of ${total} done today`}
            className="w-24 [&_[data-slot=progress-indicator]]:bg-success"
          />
        ) : null
      }
      count={done > 0 ? `${done} of ${total} done` : null}
      numbered
      tasks={next.tasks}
      after={next.done}
      {...props}
    />
  )
}

function QuickList({
  id,
  title,
  count,
  progress,
  numbered = false,
  tasks,
  after = [],
  onEdit,
  onComplete,
}: ListProps & {
  id: string
  title: string
  /** "2 of 5 done", next to the title. */
  count?: string | null
  progress?: React.ReactNode
  numbered?: boolean
  /** Listed after `tasks`, without keys (today's done ones). */
  after?: Array<Task>
}) {
  if (!tasks.length) return null
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <div className="flex items-center gap-3 px-2.5 pb-1 max-lg:px-1">
        <h2 id={id} className="text-sm font-medium text-muted-foreground">
          {title}
        </h2>
        {count && (
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
        {progress}
      </div>
      <ul data-nav="list" className="flex flex-col">
        {[...tasks, ...after].map((task, i) => (
          <RowContextMenu
            key={task.id}
            menu={
              <TaskMenuItems
                task={task}
                onEdit={onEdit}
                onComplete={onComplete}
              />
            }
            render={
              <li data-nav-row className="group/row flex items-center gap-1" />
            }
          >
            <TaskCheck task={task} onComplete={onComplete} />

            <Button
              data-nav-item
              variant="ghost"
              className="min-w-0 flex-1 justify-start max-lg:px-1"
              onClick={() =>
                onEdit({ kind: 'task', mode: 'view', taskId: task.id })
              }
            >
              {numbered && i < UP_NEXT_KEYS && (
                <Kbd className="max-lg:hidden">{i + 1}</Kbd>
              )}
              <TaskTitle task={task} />
              <TaskAge task={task} className="ml-auto" />
            </Button>

            <TaskMenu task={task} onEdit={onEdit} onComplete={onComplete} />
          </RowContextMenu>
        ))}
      </ul>
    </section>
  )
}
