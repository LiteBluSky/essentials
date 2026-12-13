/**
 * The folder tree shared by the four folder apps (the web app keeps one copy
 * per app; here one generic copy is enough): folders first, then items, each
 * level indented; folders collapse (remembered per app, like the web's
 * `useExpandedFolders`); a long press (or ⋮) opens a row's menu.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native'
import type { ComponentProps, ReactElement, ReactNode } from 'react'

import type { Folder } from '@/db/schema'
import { Sheet, Select } from '~/ui/overlays'
import type { MenuItem } from '~/ui/overlays'
import { Button, Field, Icon, Input, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

export type TreeNode<N> = {
  folder: Folder
  folders: Array<N>
}

type Row<N, I> =
  | { kind: 'folder'; node: N; depth: number }
  | { kind: 'item'; item: I; depth: number }

/** The folders opened (per app, on this phone). */
export function useExpanded(app: string) {
  const key = `${app}:expanded`
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  useEffect(() => {
    void AsyncStorage.getItem(key).then((saved) => {
      if (saved) setExpanded(new Set(JSON.parse(saved) as Array<number>))
    })
  }, [key])
  const save = useCallback(
    (next: ReadonlySet<number>) => {
      setExpanded(next)
      void AsyncStorage.setItem(key, JSON.stringify([...next]))
    },
    [key],
  )
  const toggle = useCallback(
    (id: number) => {
      const next = new Set(expanded)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      save(next)
    },
    [expanded, save],
  )
  const open = useCallback(
    (ids: Array<number>) => save(new Set([...expanded, ...ids])),
    [expanded, save],
  )
  const collapseAll = useCallback(() => save(new Set()), [save])
  return { expanded, toggle, open, collapseAll }
}

export function FolderTree<N extends TreeNode<N>, I extends { id: number }>({
  folders,
  items,
  itemsOf,
  countOf,
  expanded,
  forceOpen,
  onToggle,
  onFolderMenu,
  renderItem,
  header,
  empty,
}: {
  folders: Array<N>
  items: Array<I>
  itemsOf: (node: N) => Array<I>
  countOf: (node: N) => number
  expanded: ReadonlySet<number>
  /** Every folder open (while searching). */
  forceOpen?: boolean
  onToggle: (id: number) => void
  onFolderMenu: (node: N) => void
  renderItem: (item: I, depth: number) => ReactNode
  header?: ReactElement
  empty?: ReactElement
}) {
  const { c } = useTheme()
  const rows = useMemo(() => {
    const out: Array<Row<N, I>> = []
    const walk = (level: Array<N>, levelItems: Array<I>, depth: number) => {
      for (const node of level) {
        out.push({ kind: 'folder', node, depth })
        if (forceOpen || expanded.has(node.folder.id)) {
          walk(node.folders, itemsOf(node), depth + 1)
        }
      }
      for (const item of levelItems) out.push({ kind: 'item', item, depth })
    }
    walk(folders, items, 0)
    return out
  }, [folders, items, itemsOf, expanded, forceOpen])

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) =>
        row.kind === 'folder' ? `f${row.node.folder.id}` : `i${row.item.id}`
      }
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      contentContainerStyle={{ paddingBottom: 120 }}
      renderItem={({ item: row }) => {
        if (row.kind === 'item') return <>{renderItem(row.item, row.depth)}</>
        const open = forceOpen || expanded.has(row.node.folder.id)
        return (
          <Pressable
            onPress={() => onToggle(row.node.folder.id)}
            onLongPress={() => onFolderMenu(row.node)}
            style={({ pressed }) => [
              styles.row,
              { paddingLeft: 12 + row.depth * 20, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Icon
              name={open ? 'chevron-down' : 'chevron-right'}
              size={16}
              color={c.mutedForeground}
            />
            <Icon name="folder" size={17} color={c.mutedForeground} />
            <Text style={{ flex: 1, fontWeight: '500' }} numberOfLines={1}>
              {row.node.folder.name}
            </Text>
            <Text variant="small">{countOf(row.node)}</Text>
            <Button
              variant="ghost"
              size="icon"
              icon="more-vertical"
              accessibilityLabel={`${row.node.folder.name} menu`}
              onPress={() => onFolderMenu(row.node)}
            />
          </Pressable>
        )
      }}
    />
  )
}

/** An item row: indented to its depth, a tap opens it, a long press (or ⋮)
 * its menu. */
export function ItemRow({
  depth,
  left,
  title,
  subtitle,
  right,
  onPress,
  onMenu,
}: {
  depth: number
  left?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  right?: ReactNode
  onPress: () => void
  onMenu: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onMenu}
      style={({ pressed }) => [
        styles.row,
        { paddingLeft: 12 + depth * 20 + 22, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {left}
      <View style={{ flex: 1, gap: 1 }}>
        {typeof title === 'string' ? (
          <Text numberOfLines={1}>{title}</Text>
        ) : (
          title
        )}
        {typeof subtitle === 'string' ? (
          subtitle ? (
            <Text variant="small" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null
        ) : (
          subtitle
        )}
      </View>
      {right}
      <Button
        variant="ghost"
        size="icon"
        icon="more-vertical"
        accessibilityLabel="Menu"
        onPress={onMenu}
      />
    </Pressable>
  )
}

export type FolderOption = { id: number; name: string; depth: number }

/** The folder picker's options: top level, then every folder indented. */
export function folderOptions(options: Array<FolderOption>, top = 'Top level') {
  return [
    { value: null as number | null, label: top, depth: 0 },
    ...options.map((o) => ({
      value: o.id as number | null,
      label: o.name,
      depth: o.depth + 1,
    })),
  ]
}

/** New folder / rename + move (the web's folder dialog). */
export function FolderSheet(props: ComponentProps<typeof FolderForm>) {
  return props.open ? <FolderForm {...props} /> : null
}

function FolderForm({
  open,
  onClose,
  folder,
  parentId,
  options,
  onSave,
}: {
  open: boolean
  onClose: () => void
  /** Editing this one; null = a new folder. */
  folder: Folder | null
  /** Where a new folder goes. */
  parentId: number | null
  /** Folders it may go in (`flattenFolders(tree, folder?.id)`). */
  options: Array<FolderOption>
  onSave: (input: { name: string; parentId: number | null }) => Promise<void>
}) {
  const [name, setName] = useState(folder?.name ?? '')
  const [parent, setParent] = useState<number | null>(folder ? folder.parentId : parentId)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!name.trim()) return setError('Give it a name')
    setBusy(true)
    try {
      await onSave({ name: name.trim(), parentId: parent })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={folder ? 'Edit folder' : 'New folder'}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button onPress={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name" error={error}>
        <Input
          value={name}
          onChangeText={setName}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={save}
          invalid={!!error}
        />
      </Field>
      <Field label="In">
        <Select
          title="Folder"
          value={parent}
          options={folderOptions(options)}
          onChange={setParent}
        />
      </Field>
    </Sheet>
  )
}

/** Confirms a delete (the web's AlertDialog). */
export function confirmDelete(
  title: string,
  message: string,
  onConfirm: () => void | Promise<void>,
) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void onConfirm() },
  ])
}

/** The folder row's menu: what every folder app offers. */
export function folderMenuItems({
  newItemLabel,
  onNewItem,
  onNewFolder,
  onEdit,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  newItemLabel: string
  onNewItem: () => void
  onNewFolder: () => void
  onEdit: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
  onDelete: () => void
}): Array<MenuItem> {
  return [
    { label: newItemLabel, icon: 'plus', onPress: onNewItem },
    { label: 'New subfolder here', icon: 'folder-plus', onPress: onNewFolder },
    { label: 'Edit / move', icon: 'edit-2', onPress: onEdit },
    ...(onMoveUp
      ? [{ label: 'Move up', icon: 'arrow-up' as const, onPress: onMoveUp }]
      : []),
    ...(onMoveDown
      ? [{ label: 'Move down', icon: 'arrow-down' as const, onPress: onMoveDown }]
      : []),
    { label: 'Delete', icon: 'trash-2', destructive: true, onPress: onDelete },
  ]
}

/** Up / down among `siblings` (ids in order): the move input for
 * `moveTreeItem`, or null at the end. */
export function stepMove(
  siblings: Array<number>,
  id: number,
  step: -1 | 1,
): number | null {
  const index = siblings.indexOf(id)
  const next = index + step
  if (index < 0 || next < 0 || next >= siblings.length) return null
  return next
}

/** The folder at `id` in a tree, with its parent's children. */
export function siblingsOf<N extends TreeNode<N>>(
  roots: Array<N>,
  parentId: number | null,
): Array<N> {
  if (parentId === null) return roots
  const stack = [...roots]
  while (stack.length) {
    const node = stack.pop()!
    if (node.folder.id === parentId) return node.folders
    stack.push(...node.folders)
  }
  return []
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 4,
    minHeight: 48,
  },
})
