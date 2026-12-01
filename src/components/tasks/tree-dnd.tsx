import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type {
  DragEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react'

import { Badge } from '@/components/ui/badge'

import type { Task } from '@/db/schema'
import { HOLD_SLOP, openRowMenu, useHoldToDrag } from '@/hooks/use-hold-to-drag'
import { useMoveItem } from '@/hooks/tasks/use-move-item'
import type { MoveInput } from '@/lib/tasks/schemas'
import { childIds, isSelfOrAncestor, reorderIds } from '@/lib/tasks/tree'
import type { FolderNode, Tree } from '@/lib/tasks/tree'

// Native HTML5 drag and drop for the tree. Folders and tasks are ordered
// separately (folders always render first), so:
// - a folder can drop before/after another folder, or inside a folder
// - a task can drop before/after another task, or inside a folder
// - either can drop on the root zone to move to the end of the top level

export type DragItem = { kind: 'folder' | 'task'; id: number }
export type DropZone = 'before' | 'after' | 'inside'
export type DropTarget =
  | { kind: 'folder'; node: FolderNode }
  | { kind: 'task'; task: Task }
  | { kind: 'root' }

const EXPAND_DELAY_MS = 600
/** Touch drags scroll the page this close (px) to its top / bottom. */
const SCROLL_EDGE = 72

// Touch screens have no native drag and drop: there a row held still for a
// moment is grabbed (`useHoldToDrag`) and drags with the finger (pointer
// events; the row under it is found with `elementFromPoint` and its
// `data-dnd-key`), with the same zones, checks and move, a label following
// the finger, and the page scrolling near its top / bottom. Letting go
// without moving opens the row's menu instead.

function targetKey(target: DropTarget) {
  if (target.kind === 'root') return 'root'
  return target.kind === 'folder'
    ? `folder:${target.node.folder.id}`
    : `task:${target.task.id}`
}

function zoneFor(
  drag: DragItem,
  target: DropTarget,
  rect: DOMRect,
  clientY: number,
): DropZone | null {
  if (target.kind === 'root') return 'inside'
  if (target.kind === 'task') {
    if (drag.kind !== 'task') return null
    return clientY < rect.top + rect.height / 2 ? 'before' : 'after'
  }
  if (drag.kind === 'task') return 'inside'
  const y = (clientY - rect.top) / rect.height
  return y < 0.3 ? 'before' : y > 0.7 ? 'after' : 'inside'
}

const zoneOf = (
  drag: DragItem,
  target: DropTarget,
  e: DragEvent<HTMLElement>,
) => zoneFor(drag, target, e.currentTarget.getBoundingClientRect(), e.clientY)

/** Turns a drop into a move, or null when invalid or a no-op. */
export function resolveMove(
  tree: Tree,
  drag: DragItem,
  target: DropTarget,
  zone: DropZone,
): MoveInput | null {
  let parentId: number | null
  let index: number

  if (target.kind === 'root' || zone === 'inside') {
    parentId = target.kind === 'folder' ? target.node.folder.id : null
    index = childIds(tree, drag.kind, parentId).filter(
      (x) => x !== drag.id,
    ).length
  } else {
    const siblingId =
      target.kind === 'folder' ? target.node.folder.id : target.task.id
    parentId =
      target.kind === 'folder'
        ? target.node.folder.parentId
        : target.task.folderId
    const siblings = childIds(tree, drag.kind, parentId).filter(
      (x) => x !== drag.id,
    )
    index = siblings.indexOf(siblingId) + (zone === 'after' ? 1 : 0)
  }

  if (
    drag.kind === 'folder' &&
    parentId !== null &&
    isSelfOrAncestor(tree, drag.id, parentId)
  ) {
    return null
  }

  const current = childIds(tree, drag.kind, parentId)
  const next = reorderIds(current, drag.id, index)
  const unchanged =
    current.includes(drag.id) && current.every((id, i) => id === next[i])
  if (unchanged) return null

  return { kind: drag.kind, id: drag.id, parentId, index }
}

type DndContextValue = {
  tree: Tree
  /** What's on screen (completed tasks hidden, or only those). */
  shown: Tree
  move: (move: MoveInput) => void
  enabled: boolean
  dragging: DragItem | null
  over: { key: string; zone: DropZone } | null
  start: (item: DragItem, e: DragEvent<HTMLElement>, text: string) => void
  end: () => void
  hover: (target: DropTarget, e: DragEvent<HTMLElement>) => void
  leave: (target: DropTarget, e: DragEvent<HTMLElement>) => void
  drop: (target: DropTarget, e: DragEvent<HTMLElement>) => void
  /** Rows register their drop target under their `data-dnd-key`. */
  register: (key: string, target: DropTarget) => void
  touchStart: (
    item: DragItem,
    text: string,
    x: number,
    y: number,
    row: HTMLElement,
  ) => void
}

const noop = () => {}

// Used when a row renders outside <TreeDndProvider> (e.g. mid hot-reload):
// rows still work, just without drag and drop.
const DISABLED: DndContextValue = {
  tree: { folders: [], tasks: [] },
  shown: { folders: [], tasks: [] },
  move: noop,
  enabled: false,
  dragging: null,
  over: null,
  start: noop,
  end: noop,
  hover: noop,
  leave: noop,
  drop: noop,
  register: noop,
  touchStart: noop,
}

const DndContext = createContext<DndContextValue>(DISABLED)

export function TreeDndProvider({
  tree,
  shown = tree,
  enabled,
  onExpand,
  children,
}: {
  tree: Tree
  shown?: Tree
  enabled: boolean
  onExpand: (folderId: number) => void
  children: ReactNode
}) {
  const move = useMoveItem()
  const [dragging, setDragging] = useState<DragItem | null>(null)
  const [over, setOver] = useState<DndContextValue['over']>(null)
  const expandTimer = useRef<{ key: string; timer: number } | null>(null)

  const clearExpandTimer = () => {
    if (expandTimer.current) window.clearTimeout(expandTimer.current.timer)
    expandTimer.current = null
  }
  useEffect(() => clearExpandTimer, [])

  const end = () => {
    clearExpandTimer()
    setDragging(null)
    setOver(null)
    setTouch(null)
  }

  // Shared by mouse and touch: shows where it would land (or nothing), and
  // opens a closed folder held over its middle after a moment.
  const hoverAt = (target: DropTarget, zone: DropZone | null) => {
    if (!dragging) return false
    if (!zone || !resolveMove(tree, dragging, target, zone)) {
      if (over?.key === targetKey(target)) setOver(null)
      clearExpandTimer()
      return false
    }
    const key = targetKey(target)
    if (over?.key !== key || over.zone !== zone) setOver({ key, zone })
    if (target.kind === 'folder' && zone === 'inside') {
      if (expandTimer.current?.key !== key) {
        clearExpandTimer()
        const id = target.node.folder.id
        expandTimer.current = {
          key,
          timer: window.setTimeout(() => onExpand(id), EXPAND_DELAY_MS),
        }
      }
    } else {
      clearExpandTimer()
    }
    return true
  }

  const dropAt = (target: DropTarget, zone: DropZone | null) => {
    if (!dragging || !zone) return false
    const resolved = resolveMove(tree, dragging, target, zone)
    if (!resolved) return false
    if (resolved.parentId !== null) onExpand(resolved.parentId)
    move.mutate(resolved)
    return true
  }

  // Touch dragging: the drop targets by key, where the finger is and the
  // label following it.
  const targets = useRef(new Map<string, DropTarget>())
  const [touch, setTouch] = useState<{
    x: number
    y: number
    text: string
    /** Where it was grabbed, and the row (for its menu). */
    from: { x: number; y: number; row: HTMLElement }
    /** Past `HOLD_SLOP`: a drag, not a hold for the menu. */
    moved: boolean
  } | null>(null)
  const touchRef = useRef(touch)
  touchRef.current = touch
  const draggingRef = useRef(dragging)
  draggingRef.current = dragging
  const latest = useRef({ hoverAt, dropAt, end })
  latest.current = { hoverAt, dropAt, end }
  const touching = touch !== null
  useEffect(() => {
    if (!touching) return
    const zoneAt = (x: number, y: number) => {
      const el = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>('[data-dnd-key]')
      const target = el ? targets.current.get(el.dataset.dndKey ?? '') : null
      const drag = draggingRef.current
      if (!el || !target || !drag) return null
      return {
        target,
        zone: zoneFor(drag, target, el.getBoundingClientRect(), y),
      }
    }
    const onMove = (e: PointerEvent) => {
      const t = touchRef.current
      if (!t) return
      const moved =
        t.moved ||
        Math.abs(e.clientX - t.from.x) > HOLD_SLOP ||
        Math.abs(e.clientY - t.from.y) > HOLD_SLOP
      if (!moved) return
      const next = { ...t, x: e.clientX, y: e.clientY, moved }
      touchRef.current = next
      setTouch(next)
      const at = zoneAt(e.clientX, e.clientY)
      if (at) latest.current.hoverAt(at.target, at.zone)
      else setOver(null)
    }
    const onUp = (e: PointerEvent) => {
      const t = touchRef.current
      if (t?.moved) {
        const at = zoneAt(e.clientX, e.clientY)
        if (at) latest.current.dropAt(at.target, at.zone)
      } else if (t) {
        // Held, not dragged: the row's menu, once the touch is over.
        const { row, x, y } = t.from
        window.setTimeout(() => openRowMenu(row, x, y))
      }
      latest.current.end()
    }
    const onCancel = () => latest.current.end()
    // The finger moves the row, not the page.
    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault()
    }
    // Near the top / bottom the page scrolls.
    let frame = 0
    const scroll = () => {
      const t = touchRef.current
      if (t) {
        if (t.y < SCROLL_EDGE) window.scrollBy(0, -8)
        else if (t.y > window.innerHeight - SCROLL_EDGE) window.scrollBy(0, 8)
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      window.removeEventListener('touchmove', onTouchMove)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [touching])

  const value: DndContextValue = {
    tree,
    shown,
    move: (input) => move.mutate(input),
    enabled,
    dragging,
    over,
    start: (item, e, text) => {
      e.stopPropagation()
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', text)
      setDragging(item)
    },
    end,
    hover: (target, e) => {
      if (!dragging) return
      if (!hoverAt(target, zoneOf(dragging, target, e))) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
    },
    leave: (target, e) => {
      const related = e.relatedTarget as Node | null
      if (related && e.currentTarget.contains(related)) return
      if (over?.key === targetKey(target)) setOver(null)
      if (expandTimer.current?.key === targetKey(target)) clearExpandTimer()
    },
    drop: (target, e) => {
      if (!dragging) return
      if (dropAt(target, zoneOf(dragging, target, e))) {
        e.preventDefault()
        e.stopPropagation()
      }
      end()
    },
    register: (key, target) => {
      targets.current.set(key, target)
    },
    touchStart: (item, text, x, y, row) => {
      setDragging(item)
      setTouch({ x, y, text, from: { x, y, row }, moved: false })
    },
  }

  return (
    <DndContext value={value}>
      {children}
      {touch?.moved && (
        <Badge
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-60 -translate-x-1/2 -translate-y-[150%] truncate shadow-md"
          style={{ left: touch.x, top: touch.y }}
        >
          {touch.text}
        </Badge>
      )}
    </DndContext>
  )
}

function useDnd() {
  return useContext(DndContext)
}

/** Props + state for a row that can be dragged and dropped onto. */
export function useTreeRowDnd(
  item: DragItem,
  target: DropTarget,
  dragText: string,
) {
  const dnd = useDnd()
  const key = targetKey(target)
  dnd.register(key, target)
  const dropZone = dnd.over?.key === key ? dnd.over.zone : undefined
  const isDragging =
    dnd.dragging?.kind === item.kind && dnd.dragging.id === item.id
  const hold = useHoldToDrag(dnd.enabled, (x, y, row) =>
    dnd.touchStart(item, dragText, x, y, row),
  )

  return {
    dropZone,
    isDragging,
    rowProps: {
      ...hold,
      'data-dnd-key': key,
      draggable: dnd.enabled,
      // Native drag and drop is the mouse's: a finger's long press would
      // start the browser's own drag, not the hold above.
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        e.currentTarget.draggable = dnd.enabled && e.pointerType === 'mouse'
      },
      onDragStart: (e: DragEvent<HTMLElement>) => dnd.start(item, e, dragText),
      onDragEnd: dnd.end,
      onDragOver: (e: DragEvent<HTMLElement>) => dnd.hover(target, e),
      onDragLeave: (e: DragEvent<HTMLElement>) => dnd.leave(target, e),
      onDrop: (e: DragEvent<HTMLElement>) => dnd.drop(target, e),
    },
  }
}

/** Drop zone for moving an item to the end of the top level. */
export function useRootDrop() {
  const dnd = useDnd()
  const target: DropTarget = { kind: 'root' }
  dnd.register('root', target)
  return {
    visible: dnd.dragging !== null,
    active: dnd.over?.key === 'root',
    dropProps: {
      'data-dnd-key': 'root',
      onDragOver: (e: DragEvent<HTMLElement>) => dnd.hover(target, e),
      onDragLeave: (e: DragEvent<HTMLElement>) => dnd.leave(target, e),
      onDrop: (e: DragEvent<HTMLElement>) => dnd.drop(target, e),
    },
  }
}

/**
 * Keyboard-friendly alternative to dragging: shift an item one place among
 * its siblings. Returns undefined when it can't move that way.
 */
export function useShiftItem(item: DragItem, parentId: number | null) {
  const dnd = useDnd()
  // Step past the neighbour on screen; hidden (e.g. completed) siblings in
  // between keep their places.
  const siblings = childIds(dnd.shown, item.kind, parentId)
  const index = siblings.indexOf(item.id)
  const shift = (delta: -1 | 1) => {
    const neighbour = siblings.at(index + delta)
    if (index === -1 || index + delta < 0 || neighbour === undefined) {
      return undefined
    }
    const rest = childIds(dnd.tree, item.kind, parentId).filter(
      (x) => x !== item.id,
    )
    const next = rest.indexOf(neighbour) + (delta === 1 ? 1 : 0)
    return () => dnd.move({ ...item, parentId, index: next })
  }
  return { up: shift(-1), down: shift(1) }
}
