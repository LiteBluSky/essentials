import { z } from 'zod'

// The colours a folder can have (every app with folders: Bookmarks, Notes,
// Tasks, Contacts, Passwords). Stored by key (the Calendar's names), so the
// shades can change without touching the data; null = no colour. The classes
// are spelled out in full so Tailwind finds them: `swatch` for the picker,
// `icon` for the folder icon (tree rows and grid tiles), `tile` for the
// phone grid's folder tile.
export const FOLDER_COLORS = [
  {
    key: 'red',
    label: 'Red',
    swatch: 'bg-red-500',
    icon: 'text-red-500 fill-red-500/25',
    tile: 'border-red-500/30 bg-red-500/10',
  },
  {
    key: 'orange',
    label: 'Orange',
    swatch: 'bg-orange-500',
    icon: 'text-orange-500 fill-orange-500/25',
    tile: 'border-orange-500/30 bg-orange-500/10',
  },
  {
    key: 'amber',
    label: 'Amber',
    swatch: 'bg-amber-400',
    icon: 'text-amber-500 fill-amber-400/30',
    tile: 'border-amber-400/40 bg-amber-400/10',
  },
  {
    key: 'yellow',
    label: 'Yellow',
    swatch: 'bg-yellow-300',
    icon: 'text-yellow-500 fill-yellow-300/40',
    tile: 'border-yellow-400/40 bg-yellow-300/15',
  },
  {
    key: 'lime',
    label: 'Lime',
    swatch: 'bg-lime-400',
    icon: 'text-lime-600 fill-lime-400/30',
    tile: 'border-lime-500/30 bg-lime-400/10',
  },
  {
    key: 'green',
    label: 'Green',
    swatch: 'bg-green-600',
    icon: 'text-green-600 fill-green-600/25',
    tile: 'border-green-600/30 bg-green-600/10',
  },
  {
    key: 'emerald',
    label: 'Emerald',
    swatch: 'bg-emerald-500',
    icon: 'text-emerald-500 fill-emerald-500/25',
    tile: 'border-emerald-500/30 bg-emerald-500/10',
  },
  {
    key: 'teal',
    label: 'Teal',
    swatch: 'bg-teal-500',
    icon: 'text-teal-500 fill-teal-500/25',
    tile: 'border-teal-500/30 bg-teal-500/10',
  },
  {
    key: 'cyan',
    label: 'Cyan',
    swatch: 'bg-cyan-400',
    icon: 'text-cyan-500 fill-cyan-400/30',
    tile: 'border-cyan-400/40 bg-cyan-400/10',
  },
  {
    key: 'sky',
    label: 'Sky',
    swatch: 'bg-sky-500',
    icon: 'text-sky-500 fill-sky-500/25',
    tile: 'border-sky-500/30 bg-sky-500/10',
  },
  {
    key: 'blue',
    label: 'Blue',
    swatch: 'bg-blue-600',
    icon: 'text-blue-600 fill-blue-600/25',
    tile: 'border-blue-600/30 bg-blue-600/10',
  },
  {
    key: 'indigo',
    label: 'Indigo',
    swatch: 'bg-indigo-500',
    icon: 'text-indigo-500 fill-indigo-500/25',
    tile: 'border-indigo-500/30 bg-indigo-500/10',
  },
  {
    key: 'violet',
    label: 'Violet',
    swatch: 'bg-violet-500',
    icon: 'text-violet-500 fill-violet-500/25',
    tile: 'border-violet-500/30 bg-violet-500/10',
  },
  {
    key: 'pink',
    label: 'Pink',
    swatch: 'bg-pink-500',
    icon: 'text-pink-500 fill-pink-500/25',
    tile: 'border-pink-500/30 bg-pink-500/10',
  },
  {
    key: 'stone',
    label: 'Grey',
    swatch: 'bg-stone-500',
    icon: 'text-stone-500 fill-stone-500/25',
    tile: 'border-stone-500/30 bg-stone-500/10',
  },
] as const

export type FolderColor = (typeof FOLDER_COLORS)[number]['key']

const KEYS = FOLDER_COLORS.map((c) => c.key) as [
  FolderColor,
  ...Array<FolderColor>,
]

/** A folder's colour in each app's `folderInput`: a key, null = none, left
 * out = unchanged (the assistant's renames). */
export const folderColor = z.enum(KEYS).nullable().optional()

function find(key: string | null | undefined) {
  return key ? FOLDER_COLORS.find((c) => c.key === key) : undefined
}

/** The folder icon's classes for a stored colour ('' = the default). */
export function folderIconClass(key: string | null | undefined) {
  return find(key)?.icon ?? ''
}

/** The grid tile's classes for a stored colour ('' = the default). */
export function folderTileClass(key: string | null | undefined) {
  return find(key)?.tile ?? ''
}

/** Just the tile's border colour (its `border-…` class), for what sits on
 * the tile, like the item count badge. '' = no colour. */
export function folderBorderClass(key: string | null | undefined) {
  return (
    find(key)
      ?.tile.split(' ')
      .find((c) => c.startsWith('border-')) ?? ''
  )
}
