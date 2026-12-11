import { CheckIcon, CopyIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import type { Components } from 'react-markdown'

import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from '@/components/ui/toast'

// Parts shared by the rendered markdown (the notes preview, chat answers,
// Advice): code blocks with a copy button, and GFM tables drawn with
// shadcn's `Table` (bordered, a muted header row, scrolling sideways when
// wide) instead of bare prose tables.

/** How long the copy button shows its tick. */
const COPIED_MS = 1500

/** A code block with a button (top right, outside what scrolls) that copies
 * its text. Shown on hover / focus with a mouse, always on touch screens;
 * never printed. */
export function CodeBlock(props: ComponentProps<'pre'>) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    const text = (ref.current?.textContent ?? '').replace(/\n$/, '')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.add({ title: 'Code copied', type: 'success' })
    } catch {
      toast.add({ title: "Couldn't copy code", type: 'error' })
    }
  }

  return (
    <div data-code-block className="group/code">
      <pre ref={ref} {...props} />
      <Hint label={'Copy code'}>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={copied ? 'Copied' : 'Copy code'}
          className="absolute top-1.5 right-1.5 opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 print:hidden"
          onClick={() => void copy()}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </Hint>
    </div>
  )
}

/** react-markdown components for code blocks and tables (GFM's column
 * alignment comes through as each cell's `style`). */
export const MARKDOWN_PARTS: Components = {
  pre: ({ node: _node, ...props }) => <CodeBlock {...props} />,
  table: ({ node: _node, ...props }) => (
    <div data-markdown-table className="not-prose rounded-lg border">
      <Table {...props} />
    </div>
  ),
  thead: ({ node: _node, ...props }) => (
    <TableHeader className="bg-muted/50" {...props} />
  ),
  tbody: ({ node: _node, ...props }) => <TableBody {...props} />,
  tr: ({ node: _node, ...props }) => (
    <TableRow className="hover:bg-transparent" {...props} />
  ),
  th: ({ node: _node, ...props }) => <TableHead className="px-3" {...props} />,
  td: ({ node: _node, ...props }) => (
    <TableCell
      className="px-3 align-top whitespace-normal tabular-nums"
      {...props}
    />
  ),
}
