/**
 * The phone's stand-in for `@anthropic-ai/sdk` (Metro maps it here): just
 * what `src/server/llm.server.ts` uses, `beta.messages.create` and
 * `.stream`, over plain fetch. The phone never streams (React Native's fetch
 * can't read a response as it arrives), so `stream` makes one call and hands
 * its text over in one piece.
 */

type Params = Record<string, unknown> & { betas?: Array<string> }
type Message = { content: Array<{ type: string; text?: string }> } & Record<
  string,
  unknown
>

const API = 'https://api.anthropic.com/v1/messages'

class Messages {
  constructor(
    private readonly apiKey: string,
    private readonly timeout: number,
  ) {}

  async create(params: Params, options?: { signal?: AbortSignal }) {
    const { betas, ...body } = params
    const timeout = AbortSignal.timeout(this.timeout)
    const res = await fetch(API, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        ...(betas?.length && { 'anthropic-beta': betas.join(',') }),
      },
      body: JSON.stringify(body),
      signal: options?.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout,
    })
    const text = await res.text()
    if (!res.ok) {
      let message = text.slice(0, 300)
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } }
        message = parsed.error?.message ?? message
      } catch {
        // Not JSON: keep the text.
      }
      throw new Error(`${res.status} ${message}`)
    }
    return JSON.parse(text) as Message
  }

  stream(params: Params, options?: { signal?: AbortSignal }) {
    const handlers: Array<(delta: string) => void> = []
    const message = this.create(params, options)
    return {
      on(event: string, handler: (delta: string) => void) {
        if (event === 'text') handlers.push(handler)
        return this
      },
      async finalMessage() {
        const result = await message
        const text = result.content
          .flatMap((block) => (block.type === 'text' ? [block.text ?? ''] : []))
          .join('')
        if (text) handlers.forEach((handler) => handler(text))
        return result
      },
    }
  }
}

export default class Anthropic {
  readonly beta: { messages: Messages }

  constructor(options: { apiKey: string; timeout?: number }) {
    this.beta = {
      messages: new Messages(options.apiKey, options.timeout ?? 90_000),
    }
  }
}
