import ReactMarkdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

import { MARKDOWN_PARTS } from '@/components/markdown-parts'
import { ReferenceChip } from '@/components/reference'
import { readReference, remarkReferences } from '@/lib/references'

// An answer's markdown (GFM + line breaks, like the notes preview, with the
// same `.markdown` + typography styles, a size smaller): headings, lists,
// shadcn tables and code blocks with a copy button. Links open in a new tab;
// raw HTML stays text; `@type(name#id)` references become clickable chips.
const PLUGINS = [remarkGfm, remarkBreaks, remarkReferences]

export function ChatMarkdown({ children }: { children: string }) {
  return (
    <div
      data-chat-markdown
      className="markdown prose prose-sm prose-neutral max-w-none dark:prose-invert"
    >
      <ReactMarkdown
        remarkPlugins={PLUGINS}
        components={{
          ...MARKDOWN_PARTS,
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer" />
          ),
          span: ({ node: _node, ...props }) => {
            const reference = readReference(
              (props as Record<string, unknown>)['data-ref'],
            )
            return reference ? (
              <ReferenceChip reference={reference} />
            ) : (
              <span {...props} />
            )
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
