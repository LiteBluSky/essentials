import { SquareIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ButtonGroup, ButtonGroupText } from '@/components/ui/button-group'
import { ASSISTANT_NAME } from '@/lib/assistant'
import { stopSpeaking, useSpeaking } from '@/lib/speech'

/** The EQ's bars: each bounces on its own beat (`eq-bar` in styles.css). */
const BARS = [0, 0.3, 0.15, 0.45, 0.1]

/**
 * While Jarvis reads an answer aloud (`lib/speech.ts`), on every page
 * (mounted once in `__root.tsx`): a pill at the bottom centre, above the
 * phones' dock, with a bouncing EQ and Stop (Esc still stops it too).
 */
export function SpeakingIndicator() {
  const speaking = useSpeaking()
  if (!speaking) return null

  return (
    <div
      role="status"
      aria-live="polite"
      // Above the page and the dock (z-40), under dialogs and menus (z-50).
      className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
      data-speaking-indicator
      data-no-swipe
    >
      <ButtonGroup className="pointer-events-auto rounded-md bg-background shadow-md">
        <ButtonGroupText className="h-9 gap-2 text-xs lg:h-7">
          <span aria-hidden className="flex h-4 items-center gap-0.5">
            {BARS.map((delay, i) => (
              <span
                key={i}
                className="eq-bar h-full w-0.75 origin-center rounded-full bg-primary"
                style={{ animationDelay: `-${delay}s` }}
              />
            ))}
          </span>
          {ASSISTANT_NAME} is speaking
        </ButtonGroupText>
        <Button
          variant="outline"
          className="h-9 lg:h-7"
          size="sm"
          onClick={stopSpeaking}
        >
          <SquareIcon data-icon="inline-start" className="fill-current" />
          Stop
        </Button>
      </ButtonGroup>
    </div>
  )
}
