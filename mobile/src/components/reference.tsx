import { Text as RNText } from 'react-native'
import type { TextStyle } from 'react-native'

import { splitReferences } from '@/lib/references'
import type { Reference } from '@/lib/references'
import { resolveReference } from '@/server/search.functions'
import { openTarget, openUrl } from '~/lib/open'
import { useToast } from '~/ui/overlays'
import { Text } from '~/ui/primitives'
import { useTheme } from '~/ui/theme'

/** Opens what a reference points at (the web's `useOpenReference`): by id,
 * else by name; a bookmark opens its site. */
export function useOpenReference() {
  const toast = useToast()
  return async (ref: Reference) => {
    try {
      const found = await resolveReference({
        data: { app: ref.app, id: ref.id, name: ref.name },
      })
      if (!found) {
        toast({ title: `Couldn't find ${ref.name}`, type: 'error' })
        return
      }
      if (found.url) await openUrl(found.url)
      else openTarget({ app: ref.app, kind: 'item', id: found.id })
    } catch (error) {
      toast({
        title: "Couldn't open it",
        description: error instanceof Error ? error.message : String(error),
        type: 'error',
      })
    }
  }
}

/** A reference as a tappable `@Name`. */
export function ReferenceChip({ reference }: { reference: Reference }) {
  const { c } = useTheme()
  const open = useOpenReference()
  return (
    <RNText
      onPress={() => void open(reference)}
      style={{
        color: c.foreground,
        backgroundColor: c.muted,
        fontWeight: '500',
      }}
    >
      {` @${reference.name} `}
    </RNText>
  )
}

/** Plain text with its references as chips (task descriptions, contact
 * context, the user's chat messages). */
export function ReferenceText({
  text,
  style,
  variant,
}: {
  text: string
  style?: TextStyle
  variant?: 'body' | 'muted'
}) {
  return (
    <Text variant={variant} style={style} selectable>
      {splitReferences(text).map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <ReferenceChip key={i} reference={part} />
        ),
      )}
    </Text>
  )
}
