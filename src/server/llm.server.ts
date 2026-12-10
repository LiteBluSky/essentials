import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'

import type { Attachment, IMAGE_TYPES } from '@/lib/attachments'
import { readSettings } from './settings.server'

// Server-only: talking to the LLM, shared by the Tell me field and the Chat
// app. Two providers (Settings › Provider): any OpenAI-compatible chat
// completions API (OpenRouter by default, plain fetch) or Anthropic's own
// API (the official SDK). A conversation is a list of neutral `Turn`s that
// each provider converts to its own format; every call returns the tool
// calls, the text and what it cost.

export type LlmProvider = 'openai' | 'anthropic'

const OPENROUTER = 'https://openrouter.ai/api/v1'
const DEFAULT_MODEL: Record<LlmProvider, string> = {
  openai: 'anthropic/claude-haiku-5.5',
  anthropic: 'claude-opus-5-5',
}

export type LlmConfig = {
  provider: LlmProvider
  key: string
  baseUrl: string
  model: string
}

/** The configured LLM, or null when there's no API key. */
export async function llmConfig(): Promise<LlmConfig | null> {
  const settings = await readSettings()
  if (!settings.LLM_API_KEY) return null
  const provider: LlmProvider =
    settings.LLM_PROVIDER === 'anthropic' ? 'anthropic' : 'openai'
  return {
    provider,
    key: settings.LLM_API_KEY,
    baseUrl: (settings.LLM_BASE_URL || OPENROUTER).replace(/\/+$/, ''),
    model: settings.LLM_MODEL || DEFAULT_MODEL[provider],
  }
}

export async function assistantConfigured() {
  return (await llmConfig()) !== null
}

/** The provider and model a request would use (for the history log). */
export async function currentModel() {
  const config = await llmConfig()
  return config && { provider: config.provider, model: config.model }
}

/** A tool, in a neutral shape: each provider wraps it its own way. */
export type ToolDef = {
  name: string
  description: string
  /** JSON schema of the arguments (an object). */
  parameters: Record<string, unknown>
}

export type ToolCall = { id: string; name: string; args: unknown }

/** One step of a conversation. An assistant turn keeps the provider's raw
 * content (Anthropic: its blocks, thinking included) to send back
 * unchanged within a tool loop. */
export type Turn =
  | {
      role: 'user'
      text: string
      /** Files sent with this message (only the current one has them). */
      attachments?: Array<Attachment>
    }
  | { role: 'assistant'; text: string; calls: Array<ToolCall>; raw?: unknown }
  | { role: 'tool'; results: Array<{ id: string; content: string }> }

/** What a model call (or several, added up) cost. */
export type ModelUsage = {
  provider: LlmProvider
  model: string
  inputTokens: number | null
  outputTokens: number | null
  /** US dollars; null when unknown (no price for the model / provider). */
  costUsd: number | null
}

export type ModelReply = ModelUsage & {
  calls: Array<ToolCall>
  text: string
  raw?: unknown
}

/** `a` + `b` (tokens and cost; an unknown cost stays unknown). */
export function addUsage(a: ModelUsage | null, b: ModelUsage): ModelUsage {
  if (!a) return b
  const plus = (x: number | null, y: number | null) =>
    x === null || y === null ? null : x + y
  return {
    provider: b.provider,
    model: b.model,
    inputTokens: plus(a.inputTokens, b.inputTokens) ?? b.inputTokens,
    outputTokens: plus(a.outputTokens, b.outputTokens) ?? b.outputTokens,
    costUsd: plus(a.costUsd, b.costUsd),
  }
}

/** One call: the conversation so far in, the next assistant turn out. */
export function callModel(
  config: LlmConfig,
  request: {
    system: string
    turns: Array<Turn>
    tools: Array<ToolDef>
    /** The provider's own web search (Anthropic's server tool, OpenRouter's
     * web plugin), for this call only. */
    webSearch?: boolean
    /** Streams the answer: called with each piece of text as it comes. */
    onText?: (delta: string) => void
    /** Aborts the call (the user cancelled the request). */
    signal?: AbortSignal
  },
): Promise<ModelReply> {
  return config.provider === 'anthropic'
    ? callAnthropic(config, request)
    : callOpenAi(config, request)
}

// ---- OpenAI-compatible -------------------------------------------------------

const completion = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string().nullish(),
                function: z.object({ name: z.string(), arguments: z.string() }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
  model: z.string().nullish(),
  usage: z
    .object({
      prompt_tokens: z.number().nullish(),
      completion_tokens: z.number().nullish(),
      // OpenRouter: what the request cost, in credits (= US dollars).
      cost: z.number().nullish(),
    })
    .nullish(),
})

/** A text file, as the model reads it. */
function fileText(file: Attachment) {
  return `<file name="${file.name.replace(/"/g, "'")}">
${file.data}
</file>`
}

function toOpenAi(turns: Array<Turn>) {
  return turns.flatMap((turn): Array<Record<string, unknown>> => {
    if (turn.role === 'user') {
      if (!turn.attachments?.length) {
        return [{ role: 'user', content: turn.text }]
      }
      // Files first, then what the user said about them.
      return [
        {
          role: 'user',
          content: [
            ...turn.attachments.map((file) =>
              file.kind === 'image'
                ? {
                    type: 'image_url',
                    image_url: {
                      url: `data:${file.mediaType};base64,${file.data}`,
                    },
                  }
                : file.kind === 'pdf'
                  ? {
                      type: 'file',
                      file: {
                        filename: file.name,
                        file_data: `data:application/pdf;base64,${file.data}`,
                      },
                    }
                  : { type: 'text', text: fileText(file) },
            ),
            { type: 'text', text: turn.text },
          ],
        },
      ]
    }
    if (turn.role === 'tool') {
      return turn.results.map((result) => ({
        role: 'tool',
        tool_call_id: result.id,
        content: result.content,
      }))
    }
    return [
      {
        role: 'assistant',
        content: turn.text || null,
        ...(turn.calls.length && {
          tool_calls: turn.calls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: JSON.stringify(call.args) },
          })),
        }),
      },
    ]
  })
}

async function callOpenAi(
  config: LlmConfig,
  {
    system,
    turns,
    tools,
    webSearch,
    onText,
    signal,
  }: Parameters<typeof callModel>[1],
): Promise<ModelReply> {
  const openRouter = new URL(config.baseUrl).hostname.endsWith('openrouter.ai')
  if (webSearch && !openRouter) {
    throw new Error(
      'Web search needs Anthropic or OpenRouter (Settings → Assistant)',
    )
  }
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'system', content: system }, ...toOpenAi(turns)],
      // Not 'required': the newest Claude models reject a forced tool call.
      // The prompts ask for one instead. No temperature either: Anthropic's
      // current API version rejects it. (A plain call has no tools.)
      ...(tools.length > 0 && {
        tools: tools.map((tool) => ({ type: 'function', function: tool })),
        tool_choice: 'auto',
      }),
      // OpenRouter reports the request's cost in `usage.cost`.
      ...(openRouter && { usage: { include: true } }),
      // OpenRouter's web plugin (its search is billed in `usage.cost`).
      ...(webSearch && { plugins: [{ id: 'web', max_results: 5 }] }),
      ...(onText && { stream: true, stream_options: { include_usage: true } }),
    }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(90_000)])
      : AbortSignal.timeout(90_000),
  })
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300)
    throw new Error(`The LLM answered ${res.status}: ${detail}`)
  }
  const body = completion.parse(
    onText ? await readOpenAiStream(res, onText) : await res.json(),
  )
  const { message } = body.choices[0]
  return {
    provider: 'openai',
    model: body.model || config.model,
    inputTokens: body.usage?.prompt_tokens ?? null,
    outputTokens: body.usage?.completion_tokens ?? null,
    costUsd: body.usage?.cost ?? null,
    text: message.content ?? '',
    calls: (message.tool_calls ?? []).flatMap((call, i) => {
      try {
        return [
          {
            id: call.id || `call_${i}`,
            name: call.function.name,
            args: JSON.parse(call.function.arguments || '{}') as unknown,
          },
        ]
      } catch {
        return []
      }
    }),
  }
}

const chunk = z.object({
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            tool_calls: z
              .array(
                z.object({
                  index: z.number().nullish(),
                  id: z.string().nullish(),
                  function: z
                    .object({
                      name: z.string().nullish(),
                      arguments: z.string().nullish(),
                    })
                    .nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
  model: z.string().nullish(),
  usage: completion.shape.usage,
})

/** A streamed completion (server-sent events), put back together as the
 * non-streamed body; `onText` gets the text as it comes. */
async function readOpenAiStream(
  res: Response,
  onText: (delta: string) => void,
) {
  if (!res.body) throw new Error('The LLM sent no stream')
  let content = ''
  let model: string | null = null
  let usage: z.infer<typeof completion>['usage'] = null
  const calls: Array<{ id: string; name: string; arguments: string }> = []
  const decoder = new TextDecoder()
  let buffer = ''
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return // Comments (": OPENROUTER PROCESSING").
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return
    const json = JSON.parse(data) as { error?: { message?: string } }
    if (json.error) {
      throw new Error(`The LLM failed: ${json.error.message ?? 'unknown'}`)
    }
    const part = chunk.parse(json)
    model = part.model || model
    usage = part.usage ?? usage
    const delta = part.choices?.[0]?.delta
    if (delta?.content) {
      content += delta.content
      onText(delta.content)
    }
    for (const call of delta?.tool_calls ?? []) {
      const i = call.index ?? calls.length - 1
      calls[i] ??= { id: '', name: '', arguments: '' }
      if (call.id) calls[i].id = call.id
      if (call.function?.name) calls[i].name += call.function.name
      if (call.function?.arguments) {
        calls[i].arguments += call.function.arguments
      }
    }
  }
  for await (const bytes of res.body) {
    buffer += decoder.decode(bytes, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    lines.forEach((line) => handle(line.trim()))
  }
  handle(buffer.trim())
  return {
    choices: [
      {
        message: {
          content,
          tool_calls: calls.filter(Boolean).map((call) => ({
            id: call.id,
            function: { name: call.name, arguments: call.arguments },
          })),
        },
      },
    ],
    model,
    usage,
  }
}

// ---- Anthropic ---------------------------------------------------------------

/** Anthropic's prices per million tokens (input, output), in US dollars.
 * Unlisted models get no cost. */
const ANTHROPIC_PRICES: Partial<Record<string, [number, number]>> = {
  'claude-fable-5-2': [8, 40],
  'claude-fable-5-1': [10, 50],
  'claude-fable-5': [10, 50],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-opus-4-7': [5, 25],
  'claude-opus-4-6': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-sonnet-4-6': [3, 15],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-haiku-4-5': [1, 5],
}

function anthropicCost(model: string, input: number, output: number) {
  const price = ANTHROPIC_PRICES[model]
  if (!price) return null
  return (input * price[0] + output * price[1]) / 1_000_000
}

/** Models that take `output_config.effort`, and those that accept the
 * server-side refusal fallback. */
const TAKES_EFFORT = /^claude-(opus|sonnet|haiku|fable|mythos)-5/
const TAKES_FALLBACK = /^claude-(fable-5-[12]|opus-5|sonnet-5-5)/
/** Models with the dynamic-filtering web search; older ones get the basic
 * one. */
const NEW_WEB_SEARCH =
  /^claude-(fable|mythos|opus-5|sonnet-5|opus-4-[678]|sonnet-4-6)/
/** Searches one call may run, and what each costs ($10 per 1,000). */
const MAX_SEARCHES = 5
const SEARCH_USD = 0.01
/** A long search turn can pause; it's resumed this many times at most. */
const MAX_RESUMES = 3

function toAnthropic(
  turns: Array<Turn>,
): Array<Anthropic.Beta.BetaMessageParam> {
  return turns.flatMap((turn): Array<Anthropic.Beta.BetaMessageParam> => {
    if (turn.role === 'user') {
      if (!turn.attachments?.length) {
        return [{ role: 'user', content: turn.text }]
      }
      const files = turn.attachments.map(
        (file): Anthropic.Beta.BetaContentBlockParam =>
          file.kind === 'image'
            ? {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: file.mediaType as (typeof IMAGE_TYPES)[number],
                  data: file.data,
                },
              }
            : file.kind === 'pdf'
              ? {
                  type: 'document',
                  title: file.name,
                  source: {
                    type: 'base64',
                    media_type: 'application/pdf',
                    data: file.data,
                  },
                }
              : { type: 'text', text: fileText(file) },
      )
      // The tool loop sends them again with every call: cached after the
      // first, they're read back at a tenth of the price.
      files[files.length - 1] = {
        ...files[files.length - 1],
        cache_control: { type: 'ephemeral' },
      } as Anthropic.Beta.BetaContentBlockParam
      return [
        {
          role: 'user',
          content: [...files, { type: 'text', text: turn.text }],
        },
      ]
    }
    if (turn.role === 'tool') {
      // All of a turn's results go back in one user message.
      return [
        {
          role: 'user',
          content: turn.results.map((result) => ({
            type: 'tool_result' as const,
            tool_use_id: result.id,
            content: result.content,
          })),
        },
      ]
    }
    // Within a tool loop, the blocks go back unchanged (thinking included);
    // earlier, saved turns are just their text.
    if (turn.raw) {
      return [
        {
          role: 'assistant',
          content: turn.raw,
        } as Anthropic.Beta.BetaMessageParam,
      ]
    }
    return turn.text ? [{ role: 'assistant', content: turn.text }] : []
  })
}

async function callAnthropic(
  config: LlmConfig,
  {
    system,
    turns,
    tools,
    webSearch,
    onText,
    signal,
  }: Parameters<typeof callModel>[1],
): Promise<ModelReply> {
  const client = new Anthropic({ apiKey: config.key, timeout: 90_000 })
  const fallback = TAKES_FALLBACK.test(config.model)
  const allTools: Array<Anthropic.Beta.BetaToolUnion> = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as Anthropic.Beta.BetaTool['input_schema'],
  }))
  if (webSearch) {
    allTools.push(
      NEW_WEB_SEARCH.test(config.model)
        ? {
            type: 'web_search_20260209',
            name: 'web_search',
            max_uses: MAX_SEARCHES,
          }
        : {
            type: 'web_search_20250305',
            name: 'web_search',
            max_uses: MAX_SEARCHES,
          },
    )
  }
  const messages = toAnthropic(turns)
  // A search turn that runs long comes back paused (`pause_turn`): it's
  // sent back as is to carry on, and the parts are joined.
  const content: Array<Anthropic.Beta.BetaContentBlock> = []
  const responses: Array<Anthropic.Beta.BetaMessage> = []
  for (let resume = 0; ; resume++) {
    const params = {
      model: config.model,
      max_tokens: 16000,
      system,
      messages,
      // tool_choice stays auto (forcing a call is rejected by the newest
      // models); the prompts say when to call a tool.
      ...(allTools.length > 0 && { tools: allTools }),
      // Look-ups and short answers: little thinking needed.
      ...(TAKES_EFFORT.test(config.model) && {
        output_config: { effort: 'low' as const },
      }),
      // If a safety classifier declines, another model answers instead.
      ...(fallback && {
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default' as const,
      }),
    } satisfies Anthropic.Beta.MessageCreateParamsNonStreaming
    let part: Anthropic.Beta.BetaMessage
    if (onText) {
      const stream = client.beta.messages.stream(params, { signal })
      stream.on('text', (delta) => onText(delta))
      part = await stream.finalMessage()
    } else {
      part = await client.beta.messages.create(params, { signal })
    }
    responses.push(part)
    content.push(...part.content)
    if (part.stop_reason !== 'pause_turn' || resume >= MAX_RESUMES) break
    messages.push({ role: 'assistant', content: part.content })
  }
  const response = responses[responses.length - 1]
  if (response.stop_reason === 'refusal') {
    throw new Error('The model declined to answer that')
  }

  // Price each model that ran (a fallback model bills at its own rates),
  // plus the searches.
  const hops = responses.flatMap((part) => priceHops(part, config.model))
  const searches = responses.reduce(
    (n, part) => n + (part.usage.server_tool_use?.web_search_requests ?? 0),
    0,
  )
  const costs = [
    ...hops.map((hop) => anthropicCost(hop.model, hop.input, hop.output)),
    searches * SEARCH_USD,
  ]

  return {
    provider: 'anthropic',
    model: response.model,
    inputTokens: hops.reduce((n, hop) => n + hop.input, 0),
    outputTokens: hops.reduce((n, hop) => n + hop.output, 0),
    costUsd: costs.some((c) => c === null)
      ? null
      : costs.reduce<number>((n, c) => n + (c ?? 0), 0),
    text: content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join(''),
    calls: content.flatMap((block) =>
      block.type === 'tool_use'
        ? [{ id: block.id, name: block.name, args: block.input }]
        : [],
    ),
    raw: content,
  }
}

/** The models that ran for one response and the tokens each used. */
function priceHops(response: Anthropic.Beta.BetaMessage, model: string) {
  const usage = response.usage
  return usage.iterations?.length
    ? usage.iterations.map((hop) => ({
        model: ('model' in hop ? hop.model : null) ?? model,
        input:
          hop.input_tokens +
          hop.cache_creation_input_tokens +
          hop.cache_read_input_tokens,
        output: hop.output_tokens,
      }))
    : [
        {
          model: response.model,
          input:
            usage.input_tokens +
            (usage.cache_creation_input_tokens ?? 0) +
            (usage.cache_read_input_tokens ?? 0),
          output: usage.output_tokens,
        },
      ]
}

// ---- Time --------------------------------------------------------------------

/** "Thursday, 12/11/2026, 14:05" in `timeZone`. */
export function localTime(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

/**
 * The next two weeks as the model should read dates: "Today: Thursday
 * 2026-12-10 · Tomorrow: Friday 2026-12-11 · Saturday 2026-12-12 …", in
 * `timeZone`. Models are bad at calendar arithmetic ("Friday", "the 20th"):
 * they look the day up here instead of working it out.
 */
export function dayTable(now: Date, timeZone: string, days = 14) {
  // Today's date there, then whole calendar days on from it (in UTC, so no
  // DST change can skip or repeat one).
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) =>
    Number(today.find((p) => p.type === type)?.value)
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const out: Array<string> = []
  for (let i = 0; i < days; i++) {
    const date = new Date(
      Date.UTC(part('year'), part('month') - 1, part('day') + i, 12),
    )
    const parts = fmt.formatToParts(date)
    const get = (type: string) => parts.find((p) => p.type === type)?.value
    const day = `${get('weekday')} ${get('year')}-${get('month')}-${get('day')}`
    out.push(i === 0 ? `Today: ${day}` : i === 1 ? `Tomorrow: ${day}` : day)
  }
  return out.join(' · ')
}

/** How to read dates, for every prompt that can set one. */
export function datePrompt(now: string, timeZone: string) {
  const at = new Date(now)
  return [
    `The user's local time is ${localTime(at, timeZone)} (day/month/year, ${timeZone}).`,
    `The next days (YYYY-MM-DD): ${dayTable(at, timeZone)}.`,
    'Take every date from that list (a weekday means the next one to come; "next week" is the Monday after this week); never work out a weekday or date yourself. For a date further away, count on from the list. Give due times in the user\'s local time.',
    "If the user gave no day or time, leave `due` out: never guess one. After setting a due date, check the `due` the tool returns against what the user asked and fix it with update_item if it's wrong; say the day in your reply.",
  ].join(' ')
}

/** The instant of a local wall-clock time (`YYYY-MM-DD[THH:mm]`) in
 * `timeZone`. A day alone lands at `defaultHour`. */
export function zonedTime(
  local: string,
  timeZone: string,
  defaultHour: number,
) {
  const [date, time] = local.split('T')
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time
    ? time.slice(0, 5).split(':').map(Number)
    : [defaultHour, 0]
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  // Shift by the zone's offset at that moment; twice for DST edges.
  let instant = wall
  for (let i = 0; i < 2; i++) instant = wall - offsetMs(instant, timeZone)
  const result = new Date(instant)
  if (Number.isNaN(result.getTime())) throw new Error(`Bad date: ${local}`)
  return result
}

/** How far `timeZone`'s wall clock is ahead of UTC at `instant`. */
function offsetMs(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  )
  return asUtc - Math.floor(instant / 1000) * 1000
}
