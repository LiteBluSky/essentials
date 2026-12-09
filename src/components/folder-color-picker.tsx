import { BanIcon } from 'lucide-react'

import { Hint } from '@/components/hint'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FOLDER_COLORS } from '@/lib/folder-colors'
import type { FolderColor } from '@/lib/folder-colors'
import { cn } from '@/lib/utils'

const NONE = 'none'

/** A folder's colour in its form (every app with folders): none, or one of
 * `FOLDER_COLORS`, as swatches. Shows on the folder's icon in the tree and
 * on its tile in the phone grid. */
export function FolderColorPicker({
  id,
  value,
  onChange,
}: {
  /** Labels the group (`aria-labelledby`). */
  id: string
  value: FolderColor | null | undefined
  onChange: (value: FolderColor | null) => void
}) {
  return (
    <ToggleGroup
      aria-labelledby={id}
      spacing={1}
      className="grid grid-cols-8"
      value={[value ?? NONE]}
      onValueChange={(next: Array<string>) => {
        const picked = next.at(-1)
        if (!picked) return
        onChange(picked === NONE ? null : (picked as FolderColor))
      }}
    >
      <Hint label="No colour">
        <ToggleGroupItem value={NONE} size="sm" aria-label="No colour">
          <BanIcon />
        </ToggleGroupItem>
      </Hint>
      {FOLDER_COLORS.map((color) => (
        <Hint key={color.key} label={color.label}>
          <ToggleGroupItem value={color.key} size="sm" aria-label={color.label}>
            <span className={cn('size-4 rounded-full', color.swatch)} />
          </ToggleGroupItem>
        </Hint>
      ))}
    </ToggleGroup>
  )
}
