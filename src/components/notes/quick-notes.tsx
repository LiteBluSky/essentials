import { FileTextIcon } from 'lucide-react'

import { RowContextMenu } from '@/components/row-context-menu'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Note } from '@/db/schema'
import { QUICK_COUNT, noteLabel } from '@/lib/notes/tree'
import { cn } from '@/lib/utils'
import { useUi } from '@/stores/ui'
import type { QuickNotesList } from '@/stores/ui'
import type { OpenEditor } from './editor'
import { NoteMenu, NoteMenuItems } from './note-tree'

// "Recent" (keys 1-4) and "Most viewed" (keys 5-8) above the tree. Each row
// shows the note's title, or the start of its text, and has the same hover
// menu as the note in the tree. On a phone they'd push the folders off the
// screen, so there it's one list at a time, its name a tab.
export function QuickNotes({
  recent,
  popular,
  onEdit,
}: {
  recent: Array<Note>
  popular: Array<Note>
  onEdit: OpenEditor
}) {
  const picked = useUi((s) => s.quickNotes)
  const setPicked = useUi((s) => s.setQuickNotes)
  if (!recent.length) return null
  const tabs = popular.length > 0
  const shown = tabs ? picked : 'recent'
  return (
    <div className="grid gap-4 max-sm:gap-1 sm:grid-cols-2">
      {tabs && (
        <Tabs
          value={shown}
          onValueChange={(value: QuickNotesList) => setPicked(value)}
          className="sm:hidden"
        >
          <TabsList className="w-full">
            <TabsTrigger value="recent">Recent</TabsTrigger>
            <TabsTrigger value="popular">Most viewed</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <QuickList
        title="Recent"
        notes={recent}
        firstKey={1}
        onEdit={onEdit}
        tab={tabs}
        className={cn(shown !== 'recent' && 'max-sm:hidden')}
      />
      {tabs && (
        <QuickList
          title="Most viewed"
          notes={popular}
          firstKey={QUICK_COUNT + 1}
          onEdit={onEdit}
          tab
          className={cn(shown !== 'popular' && 'max-sm:hidden')}
        />
      )}
    </div>
  )
}

function QuickList({
  title,
  notes,
  firstKey,
  onEdit,
  tab,
  className,
}: {
  title: string
  notes: Array<Note>
  firstKey: number
  onEdit: OpenEditor
  /** Named by its tab on phones, not a heading. */
  tab: boolean
  className?: string
}) {
  const id = `quick-${title.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <section
      aria-labelledby={id}
      className={cn('flex min-w-0 flex-col', className)}
    >
      <h2
        id={id}
        className={cn(
          'px-2.5 pb-1 text-sm font-medium text-muted-foreground',
          tab && 'max-sm:sr-only',
        )}
      >
        {title}
      </h2>
      <ul data-nav="list" className="flex flex-col">
        {notes.map((note, i) => (
          <RowContextMenu
            key={note.id}
            menu={<NoteMenuItems note={note} onEdit={onEdit} />}
            render={
              <li data-nav-row className="group/row flex items-center gap-1" />
            }
          >
            <Button
              data-nav-item
              variant="ghost"
              className="min-w-0 flex-1 justify-start"
              onClick={() =>
                onEdit({ kind: 'note', mode: 'view', noteId: note.id })
              }
            >
              <Kbd className="max-lg:hidden">{firstKey + i}</Kbd>
              <FileTextIcon />
              <span className="truncate">{noteLabel(note)}</span>
            </Button>

            <NoteMenu note={note} onEdit={onEdit} />
          </RowContextMenu>
        ))}
      </ul>
    </section>
  )
}
