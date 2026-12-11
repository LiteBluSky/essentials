import { useCallback, useEffect, useRef, useState } from 'react'

import { toast } from '@/components/ui/toast'

/** How long typing has to pause before it's saved. */
export const AUTOSAVE_DELAY_MS = 500

/**
 * - `idle`: nothing typed yet (or nothing to save)
 * - `pending`: changed, waiting for the pause / a save in flight to finish
 * - `saving`: on its way to the server
 * - `saved`: everything typed is saved
 * - `invalid`: what's typed can't be saved yet (a required field is empty…)
 * - `error`: the last save failed (it's retried on the next change)
 */
export type AutosaveStatus =
  'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'error'

/**
 * Saves a form as it's typed: once typing pauses, the values are saved —
 * created the first time (when it's a new item), updated after. Saves run
 * one at a time, always with the latest values; whatever is still unsaved
 * is saved when the form goes away (a dialog closed by Esc or a click
 * outside). `flush()` saves now and returns the item's id; `flush(true)`
 * also creates a new item nothing was typed into (when it's valid as is).
 */
export function useAutosave<T, TPayload>({
  value,
  id: initialId,
  prepare,
  save,
  onSaved,
  what,
  unsaved = false,
}: {
  /** The form's current values. */
  value: T
  /** The item's id when editing; null for a new one (created on first save). */
  id: number | null
  /** What to send, or null when the values can't be saved (yet). */
  prepare: (value: T, id: number | null) => TPayload | null
  /** Creates (`id` null) or updates the item; resolves to its id. */
  save: (payload: TPayload, id: number | null) => Promise<number>
  /** After each save (e.g. refresh the tree). */
  onSaved?: (id: number) => void | Promise<void>
  /** For the error toast: "Couldn't save <what>". */
  what: string
  /** Filled in from elsewhere (a share): save it even if nothing is typed. */
  unsaved?: boolean
}) {
  const key = JSON.stringify(value)
  // The values as they were last saved (or loaded): no save needed for them.
  const savedKey = useRef(unsaved ? '' : key)
  const idRef = useRef(initialId)
  const latest = useRef(value)
  latest.current = value
  const fns = useRef({ prepare, save, onSaved, what })
  fns.current = { prepare, save, onSaved, what }
  const running = useRef<Promise<number | null> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mounted = useRef(true)
  const [status, setStatus] = useState<AutosaveStatus>('idle')
  const set = (next: AutosaveStatus) => {
    if (mounted.current) setStatus(next)
  }

  const flush = useCallback(async (create = false): Promise<number | null> => {
    clearTimeout(timer.current)
    // One save at a time: wait for the one in flight, then save what's latest.
    // (Nothing awaits between the loop and `running` being set below.)
    while (running.current) await running.current.catch(() => null)
    const valueNow = latest.current
    const keyNow = JSON.stringify(valueNow)
    // Untouched: nothing to save, unless it's new and asked to be created.
    const createNow = create && idRef.current === null
    if (keyNow === savedKey.current && !createNow) return idRef.current
    const {
      prepare: prep,
      save: send,
      onSaved: after,
      what: label,
    } = fns.current
    const payload = prep(valueNow, idRef.current)
    if (payload === null) {
      set('invalid')
      return idRef.current
    }
    const run = (async () => {
      set('saving')
      try {
        const id = await send(payload, idRef.current)
        idRef.current = id
        savedKey.current = keyNow
        await after?.(id)
        // Typed more meanwhile: the next save is on its way.
        set(JSON.stringify(latest.current) === keyNow ? 'saved' : 'pending')
        return id
      } catch (error) {
        set('error')
        toast.add({
          title: `Couldn't save ${label}`,
          description: error instanceof Error ? error.message : undefined,
          type: 'error',
        })
        throw error
      } finally {
        running.current = null
      }
    })()
    running.current = run
    return run
  }, [])

  // Save once typing pauses.
  useEffect(() => {
    if (key === savedKey.current) return
    setStatus('pending')
    timer.current = setTimeout(
      () => void flush().catch(() => null),
      AUTOSAVE_DELAY_MS,
    )
    return () => clearTimeout(timer.current)
  }, [key, flush])

  // Closed with changes still waiting: save them anyway.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void flush().catch(() => null)
    }
  }, [flush])

  return {
    status,
    /** Save now (if anything changed; `true`: create it even if untouched);
     * the item's id, null if never saved. */
    flush,
    /** The item's id once it exists. */
    id: () => idRef.current,
  }
}
