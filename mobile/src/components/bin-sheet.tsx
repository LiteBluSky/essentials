import { useQuery, useQueryClient } from '@tanstack/react-query'
import { View } from 'react-native'
import type { QueryFunction, QueryKey } from '@tanstack/react-query'

import { binExpiry } from '@/lib/bin'
import { confirmDelete } from '~/components/tree'
import { Sheet, useToast } from '~/ui/overlays'
import { Button, Separator, Text } from '~/ui/primitives'

type BinRow = { id: number; title: string; folderPath: string; deletedAt: Date }

/** The bin (Bookmarks and Notes): deleted items, kept for a day. */
export function BinSheet<R extends BinRow>({
  open,
  onClose,
  queryOptions,
  treeKey,
  label,
  restore,
  remove,
  empty,
}: {
  open: boolean
  onClose: () => void
  queryOptions: { queryKey: QueryKey; queryFn?: QueryFunction<Array<R>, any, never> }
  treeKey: QueryKey
  label: (row: R) => string
  restore: (opts: { data: { id: number } }) => Promise<unknown>
  remove: (opts: { data: { id: number } }) => Promise<unknown>
  empty: () => Promise<unknown>
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const bin = useQuery({ ...queryOptions, enabled: open })
  const rows = bin.data ?? []

  async function act(fn: () => Promise<unknown>, done?: string) {
    try {
      await fn()
      if (done) toast({ title: done, type: 'success' })
    } catch (e) {
      toast({ title: "Couldn't do that", description: String(e), type: 'error' })
    }
    await queryClient.invalidateQueries({ queryKey: queryOptions.queryKey })
    await queryClient.invalidateQueries({ queryKey: treeKey })
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Bin"
      description="Deleted items are kept for a day."
      footer={
        rows.length > 0 ? (
          <Button
            variant="destructive"
            icon="trash-2"
            onPress={() =>
              confirmDelete('Empty the bin?', 'They can’t be restored after.', () =>
                act(empty),
              )
            }
          >
            Empty bin
          </Button>
        ) : undefined
      }
    >
      {rows.length === 0 && <Text variant="muted">The bin is empty.</Text>}
      {rows.map((row, i) => (
        <View key={row.id}>
          {i > 0 && <Separator />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1}>{label(row)}</Text>
              <Text variant="small" numberOfLines={1}>
                {[row.folderPath, `gone in ${binExpiry(row.deletedAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Button
              variant="ghost"
              size="icon"
              icon="rotate-ccw"
              accessibilityLabel="Restore"
              onPress={() => void act(() => restore({ data: { id: row.id } }), 'Restored')}
            />
            <Button
              variant="ghost"
              size="icon"
              icon="x"
              accessibilityLabel="Delete for good"
              onPress={() => void act(() => remove({ data: { id: row.id } }))}
            />
          </View>
        </View>
      ))}
    </Sheet>
  )
}
