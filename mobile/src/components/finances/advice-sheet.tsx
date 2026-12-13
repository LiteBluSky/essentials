import { router } from 'expo-router'
import { useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import { Switch, View } from 'react-native'

import { ASSISTANT_NAME } from '@/lib/assistant'
import { monthLabel } from '@/lib/finances/money'
import { askFinanceAdvice } from '@/server/finances.functions'
import { Markdown } from '~/components/markdown'
import { Sheet } from '~/ui/overlays'
import { Button, Input, Spinner, Text } from '~/ui/primitives'

/** Advice on a month (the web's advice dialog): one plain call with the
 * month and the five before it, plus an optional question. */
export function AdviceSheet(props: ComponentProps<typeof Advice>) {
  return props.open ? <Advice {...props} /> : null
}

function Advice({
  open,
  month,
  onClose,
}: {
  open: boolean
  month: string
  onClose: () => void
}) {
  const [question, setQuestion] = useState('')
  const [webSearch, setWebSearch] = useState(false)
  const [answer, setAnswer] = useState<{ text: string; conversationId: number | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const abort = useRef<AbortController | null>(null)

  async function ask() {
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError(null)
    try {
      const result = await askFinanceAdvice({
        data: { question, month, webSearch },
        signal: controller.signal,
      })
      setAnswer({ text: result.answer, conversationId: result.conversationId })
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setWebSearch(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        abort.current?.abort()
        onClose()
      }}
      title={`Advice on ${monthLabel(month)}`}
      description={`${ASSISTANT_NAME} looks at this month and the five before it, your recurring money, budgets and savings.`}
      footer={
        answer?.conversationId ? (
          <Button
            variant="outline"
            icon="message-square"
            onPress={() => {
              onClose()
              router.navigate(`/chat?c=${answer.conversationId}`)
            }}
          >
            Carry on in Chat
          </Button>
        ) : busy ? (
          <Button variant="outline" icon="square" onPress={() => abort.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button icon="zap" onPress={ask}>
            Ask
          </Button>
        )
      }
    >
      {!answer && (
        <>
          <Input
            value={question}
            onChangeText={setQuestion}
            multiline
            placeholder="Optional: can I afford…?"
            editable={!busy}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Switch value={webSearch} onValueChange={setWebSearch} disabled={busy} />
            <Text variant="muted">Search the web</Text>
          </View>
        </>
      )}
      {busy && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Spinner />
          <Text variant="muted">Thinking…</Text>
        </View>
      )}
      {error && <Text variant="muted">{error}</Text>}
      {answer && <Markdown text={answer.text} />}
    </Sheet>
  )
}
