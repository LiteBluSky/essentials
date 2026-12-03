import { z } from 'zod'

import type { TranscribeInput } from '@/lib/voice'
import { DEFAULT_AUDIO_MODEL, DEFAULT_WHISPER_MODEL, clock } from '@/lib/voice'
import { logRequest } from './assistant-log.server'
import { llmConfig } from './llm.server'
import { readSettings } from './settings.server'

// Server-only: voice messages turned into text (see lib/voice.ts). Either a
// Whisper-style speech-to-text API (OpenAI, Groq, a local server: Settings →
// Voice messages) or, without one, an audio model through the OpenRouter key
// the assistant already uses. Nothing is kept: the audio goes to the
// transcriber and the text comes back.

const OPENAI = 'https://api.openai.com/v1'
const TIMEOUT_MS = 90_000

const TRANSCRIBE_PROMPT =
  'Transcribe this recording exactly as spoken, in the language it is in. Reply with only the words said: no quotes, labels, timestamps or notes. If nothing is said, reply with nothing.'

type TranscribeConfig =
  | { kind: 'whisper'; baseUrl: string; key: string; model: string }
  | { kind: 'openrouter'; baseUrl: string; key: string; model: string }

/** How recordings are transcribed, or null when they can't be or voice
 * messages are switched off (the mic then uses the browser's dictation). */
export async function transcribeConfig(): Promise<TranscribeConfig | null> {
  const settings = await readSettings()
  if (settings.VOICE_MESSAGES === 'off') return null
  const model = settings.TRANSCRIBE_MODEL
  // A speech-to-text API: a key, or just a URL (a local server needs none).
  if (settings.TRANSCRIBE_API_KEY || settings.TRANSCRIBE_BASE_URL) {
    return {
      kind: 'whisper',
      baseUrl: (settings.TRANSCRIBE_BASE_URL || OPENAI).replace(/\/+$/, ''),
      key: settings.TRANSCRIBE_API_KEY,
      model: model || DEFAULT_WHISPER_MODEL,
    }
  }
  // Else OpenRouter's audio models, with the assistant's key.
  const llm = await llmConfig()
  if (llm?.provider !== 'openai') return null
  if (!new URL(llm.baseUrl).hostname.endsWith('openrouter.ai')) return null
  return {
    kind: 'openrouter',
    baseUrl: llm.baseUrl,
    key: llm.key,
    model: model || DEFAULT_AUDIO_MODEL,
  }
}

export async function voiceConfigured() {
  return (await transcribeConfig()) !== null
}

const whisperReply = z.object({ text: z.string() })

const audioReply = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullish() }) }))
    .min(1),
  model: z.string().nullish(),
  usage: z
    .object({
      prompt_tokens: z.number().nullish(),
      completion_tokens: z.number().nullish(),
      cost: z.number().nullish(),
    })
    .nullish(),
})

type Transcript = {
  text: string
  model: string
  inputTokens: number | null
  outputTokens: number | null
  costUsd: number | null
}

async function failed(res: Response): Promise<never> {
  const detail = (await res.text()).slice(0, 300)
  throw new Error(`The transcriber answered ${res.status}: ${detail}`)
}

async function viaWhisper(
  config: Extract<TranscribeConfig, { kind: 'whisper' }>,
  input: TranscribeInput,
): Promise<Transcript> {
  const form = new FormData()
  form.append(
    'file',
    new Blob([Buffer.from(input.data, 'base64')], { type: 'audio/wav' }),
    'voice.wav',
  )
  form.append('model', config.model)
  form.append('response_format', 'json')
  if (input.language) form.append('language', input.language)
  const res = await fetch(`${config.baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: config.key ? { Authorization: `Bearer ${config.key}` } : {},
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) await failed(res)
  const body = whisperReply.parse(await res.json())
  return {
    text: body.text,
    model: config.model,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
  }
}

async function viaOpenRouter(
  config: Extract<TranscribeConfig, { kind: 'openrouter' }>,
  input: TranscribeInput,
): Promise<Transcript> {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: TRANSCRIBE_PROMPT },
            {
              type: 'input_audio',
              input_audio: { data: input.data, format: 'wav' },
            },
          ],
        },
      ],
      // OpenRouter reports what it cost.
      usage: { include: true },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) await failed(res)
  const body = audioReply.parse(await res.json())
  return {
    text: body.choices[0].message.content ?? '',
    model: body.model || config.model,
    inputTokens: body.usage?.prompt_tokens ?? null,
    outputTokens: body.usage?.completion_tokens ?? null,
    costUsd: body.usage?.cost ?? null,
  }
}

/** The words said in a recording. Logged in the assistant history (source
 * `voice`, with its cost when the transcriber says), worked or not. */
export async function transcribe(input: TranscribeInput): Promise<string> {
  const config = await transcribeConfig()
  if (!config) {
    throw new Error(
      'Voice messages need a speech-to-text API or an OpenRouter key (Settings → Voice messages)',
    )
  }
  const started = Date.now()
  let transcript: Transcript | null = null
  let failure: string | null = null
  try {
    transcript =
      config.kind === 'whisper'
        ? await viaWhisper(config, input)
        : await viaOpenRouter(config, input)
    transcript.text = transcript.text.trim()
    if (!transcript.text) failure = "Didn't catch anything: try again"
  } catch (error) {
    failure =
      error instanceof Error && error.name === 'TimeoutError'
        ? 'The transcriber took too long'
        : error instanceof Error
          ? error.message
          : String(error)
  }
  await logRequest({
    text: `[voice message, ${clock(input.seconds)}]`,
    source: 'voice',
    provider: config.kind === 'whisper' ? 'speech-to-text' : 'openai',
    model: transcript?.model ?? config.model,
    inputTokens: transcript?.inputTokens ?? null,
    outputTokens: transcript?.outputTokens ?? null,
    costUsd: transcript?.costUsd ?? null,
    ok: failure === null,
    result: failure ?? transcript?.text.slice(0, 300) ?? '',
    durationMs: Date.now() - started,
    runId: null,
  })
  if (failure !== null || !transcript) throw new Error(failure ?? 'Failed')
  return transcript.text
}
