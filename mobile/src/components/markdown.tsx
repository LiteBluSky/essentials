/**
 * Markdown on the phone: parsed to mdast with GFM (the same parser the web
 * app's PDF export uses) and drawn with native views. Line breaks count
 * (like remark-breaks), task boxes toggle (`onToggleTask` gets the list
 * item's source offset, for `toggleTaskAt`), links open in the browser and
 * `@` references are chips.
 */
import * as Clipboard from 'expo-clipboard'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { ReactNode } from 'react'
import type { TextStyle } from 'react-native'
import type { ListItem, Root, RootContent } from 'mdast'

import { splitReferences } from '@/lib/references'
import { ReferenceChip } from '~/components/reference'
import { openUrl } from '~/lib/open'
import { useToast } from '~/ui/overlays'
import { Check, Icon, Separator, Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'
import type { Colors } from '~/ui/theme'

export function parseMarkdown(text: string): Root {
  return fromMarkdown(text, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
}

export function Markdown({
  text,
  onToggleTask,
}: {
  text: string
  onToggleTask?: (offset: number) => void
}) {
  const { c } = useTheme()
  const tree = useMemo(() => parseMarkdown(text), [text])
  return (
    <View style={{ gap: 10 }}>
      {tree.children.map((node, i) => (
        <Block key={i} node={node} c={c} onToggleTask={onToggleTask} />
      ))}
    </View>
  )
}

function Block({
  node,
  c,
  onToggleTask,
}: {
  node: RootContent
  c: Colors
  onToggleTask?: (offset: number) => void
}): ReactNode {
  switch (node.type) {
    case 'paragraph':
      return <Text style={styles.body}>{inline(node.children, c)}</Text>
    case 'heading': {
      const size = [0, 24, 20, 18, 16, 15, 15][node.depth]
      return (
        <Text style={{ fontSize: size, fontWeight: '700', marginTop: 6 }}>
          {inline(node.children, c)}
        </Text>
      )
    }
    case 'list':
      return (
        <View style={{ gap: 4 }}>
          {node.children.map((item, i) => (
            <Item
              key={i}
              item={item}
              marker={
                node.ordered ? `${(node.start ?? 1) + i}.` : '•'
              }
              c={c}
              onToggleTask={onToggleTask}
            />
          ))}
        </View>
      )
    case 'blockquote':
      return (
        <View style={[styles.quote, { borderColor: c.border }]}>
          {node.children.map((child, i) => (
            <Block key={i} node={child} c={c} onToggleTask={onToggleTask} />
          ))}
        </View>
      )
    case 'code':
      return <CodeBlock code={node.value} c={c} />
    case 'thematicBreak':
      return <Separator />
    case 'table':
      return (
        <ScrollView horizontal>
          <View style={[styles.table, { borderColor: c.border }]}>
            {node.children.map((row, r) => (
              <View
                key={r}
                style={[
                  styles.tableRow,
                  { borderColor: c.border },
                  r === 0 && { backgroundColor: c.muted },
                ]}
              >
                {row.children.map((cell, i) => (
                  <Text
                    key={i}
                    style={[
                      styles.cell,
                      { borderColor: c.border },
                      r === 0 && { fontWeight: '600' },
                    ]}
                  >
                    {inline(cell.children, c)}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      )
    case 'html':
      return <Text variant="mono">{node.value}</Text>
    default:
      return 'children' in node ? (
        <Text style={styles.body}>{inline(node.children as Array<RootContent>, c)}</Text>
      ) : null
  }
}

function Item({
  item,
  marker,
  c,
  onToggleTask,
}: {
  item: ListItem
  marker: string
  c: Colors
  onToggleTask?: (offset: number) => void
}) {
  const task = typeof item.checked === 'boolean'
  const offset = item.position?.start.offset
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      {task ? (
        <View style={{ paddingTop: 2 }}>
          <Check
            square
            size={18}
            checked={item.checked === true}
            onPress={
              onToggleTask && offset !== undefined
                ? () => onToggleTask(offset)
                : undefined
            }
          />
        </View>
      ) : (
        <Text style={[styles.body, { minWidth: 14 }]}>{marker}</Text>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        {item.children.map((child, i) => (
          <Block key={i} node={child} c={c} onToggleTask={onToggleTask} />
        ))}
      </View>
    </View>
  )
}

function CodeBlock({ code, c }: { code: string; c: Colors }) {
  const toast = useToast()
  return (
    <View style={[styles.code, { backgroundColor: c.muted, borderColor: c.border }]}>
      <ScrollView horizontal>
        <Text variant="mono" selectable style={{ fontSize: 13 }}>
          {code}
        </Text>
      </ScrollView>
      <Pressable
        hitSlop={8}
        accessibilityLabel="Copy the code"
        style={styles.copy}
        onPress={() => {
          void Clipboard.setStringAsync(code)
          toast({ title: 'Copied', type: 'success' })
        }}
      >
        <Icon name="copy" size={15} color={c.mutedForeground} />
      </Pressable>
    </View>
  )
}

/** A reference alone in backticks counts as one, like on the web. */
const REFERENCE_ONLY = /^@(bookmark|note|task|contact)\([^()\n]*\)$/

function inline(nodes: Array<RootContent>, c: Colors): Array<ReactNode> {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return splitReferences(node.value).map((part, j) =>
          typeof part === 'string' ? (
            part
          ) : (
            <ReferenceChip key={`${i}-${j}`} reference={part} />
          ),
        )
      case 'strong':
        return (
          <Text key={i} style={{ fontWeight: '700' }}>
            {inline(node.children, c)}
          </Text>
        )
      case 'emphasis':
        return (
          <Text key={i} style={{ fontStyle: 'italic' }}>
            {inline(node.children, c)}
          </Text>
        )
      case 'delete':
        return (
          <Text key={i} style={{ textDecorationLine: 'line-through' }}>
            {inline(node.children, c)}
          </Text>
        )
      case 'inlineCode': {
        const ref = REFERENCE_ONLY.test(node.value)
          ? splitReferences(node.value)[0]
          : null
        if (ref && typeof ref !== 'string') {
          return <ReferenceChip key={i} reference={ref} />
        }
        return (
          <Text key={i} style={inlineCode(c)}>
            {node.value}
          </Text>
        )
      }
      case 'break':
        return '\n'
      case 'link':
        return (
          <Text
            key={i}
            style={{ textDecorationLine: 'underline' }}
            onPress={() => void openUrl(node.url)}
          >
            {inline(node.children, c)}
          </Text>
        )
      case 'image':
        return (
          <Text
            key={i}
            style={{ textDecorationLine: 'underline' }}
            onPress={() => void openUrl(node.url)}
          >
            {node.alt || node.url}
          </Text>
        )
      case 'html':
        return node.value
      default:
        return 'children' in node ? inline(node.children as Array<RootContent>, c) : null
    }
  })
}

const inlineCode = (c: Colors): TextStyle => ({
  fontFamily: 'monospace',
  fontSize: 14,
  backgroundColor: c.muted,
})

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 24 },
  quote: { borderLeftWidth: 3, paddingLeft: 12, gap: 8 },
  code: { borderWidth: 1, borderRadius: 8, padding: 12, paddingRight: 36 },
  copy: { position: 'absolute', top: 8, right: 8 },
  table: { borderWidth: 1, borderRadius: 6 },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  cell: {
    minWidth: 100,
    maxWidth: 240,
    padding: 8,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
})
