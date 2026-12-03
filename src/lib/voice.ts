import { z } from 'zod'

import { base64 } from '@/lib/attachments'

// Voice messages: the mic in Jarvis's boxes records what's said, the server
// turns it into text (`transcribe.server.ts`: a Whisper-style API, else an
// audio model on OpenRouter) and the text is sent to Jarvis as the user's
// message. The audio is never kept. Claude itself takes no audio, hence the
// two steps.

/** The transcriber's model when none is set in Settings: a Whisper-style
 * API's, or the audio model used through the OpenRouter key. */
export const DEFAULT_WHISPER_MODEL = 'gpt-4o-mini-transcribe'
export const DEFAULT_AUDIO_MODEL = 'google/gemini-3.5-flash-lite'

/** A recording stops by itself after this long; longer files are refused. */
export const MAX_AUDIO_SECONDS = 600
/** What's sent: 16 kHz mono 16-bit WAV (speech needs no more), ~1.9 MB a
 * minute, which every transcriber takes whatever the browser recorded. */
const SAMPLE_RATE = 16_000
/** A voice memo file bigger than this isn't read. */
const MAX_AUDIO_FILE_BYTES = 50 * 1024 * 1024
/** The base64 WAV of `MAX_AUDIO_SECONDS`, with room for the header. */
const MAX_AUDIO_CHARS =
  Math.ceil((MAX_AUDIO_SECONDS * SAMPLE_RATE * 2) / 3) * 4 + 1024

export const transcribeInput = z.object({
  /** The WAV file's bytes, base64. */
  data: z.string().min(1).max(MAX_AUDIO_CHARS),
  /** How long it is (for the history). */
  seconds: z
    .number()
    .min(0)
    .max(MAX_AUDIO_SECONDS + 5),
  /** The browser's language ("en", "es"…), a hint for the transcriber. */
  language: z
    .string()
    .regex(/^[a-z]{2,3}$/)
    .optional(),
})
export type TranscribeInput = z.infer<typeof transcribeInput>

/** "0:42". */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ---- Browser -----------------------------------------------------------------

/** Audio files (voice memos) the paperclip / a drop take for transcribing. */
const AUDIO_EXTENSIONS = new Set([
  'm4a',
  'mp3',
  'wav',
  'ogg',
  'oga',
  'opus',
  'webm',
  'aac',
  'flac',
  'amr',
])

export const AUDIO_ACCEPT = [
  'audio/*',
  ...[...AUDIO_EXTENSIONS].map((ext) => `.${ext}`),
].join(',')

export function isAudioFile(file: File) {
  if (file.type.toLowerCase().startsWith('audio/')) return true
  const dot = file.name.lastIndexOf('.')
  return (
    dot >= 0 && AUDIO_EXTENSIONS.has(file.name.slice(dot + 1).toLowerCase())
  )
}

/** The browser's language as a 2–3 letter code, if it has one. */
export function speechLanguage() {
  const code = navigator.language.split('-')[0]?.toLowerCase() ?? ''
  return /^[a-z]{2,3}$/.test(code) ? code : undefined
}

/** A recording (webm / mp4 / any file the browser can play) as 16 kHz mono
 * WAV, base64, with its length. Throws a message for the user. */
export async function toWav(
  audio: Blob,
  name = 'The recording',
): Promise<Pick<TranscribeInput, 'data' | 'seconds'>> {
  if (audio.size > MAX_AUDIO_FILE_BYTES) {
    throw new Error(`${name} is too big (up to 50 MB)`)
  }
  const context = new AudioContext()
  let decoded: AudioBuffer
  try {
    decoded = await context.decodeAudioData(await audio.arrayBuffer())
  } catch {
    throw new Error(`${name}: can't read that audio`)
  } finally {
    void context.close()
  }
  if (decoded.duration > MAX_AUDIO_SECONDS + 1) {
    throw new Error(
      `${name} is too long (up to ${MAX_AUDIO_SECONDS / 60} minutes)`,
    )
  }
  // Mixed down to mono and resampled in one go.
  const frames = Math.max(1, Math.ceil(decoded.duration * SAMPLE_RATE))
  const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE)
  const source = offline.createBufferSource()
  source.buffer = decoded
  source.connect(offline.destination)
  source.start()
  const samples = (await offline.startRendering()).getChannelData(0)

  const bytes = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(bytes)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(at + i, value.charCodeAt(i))
    }
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true) // bytes per second
  view.setUint16(32, 2, true) // bytes per frame
  view.setUint16(34, 16, true) // bits per sample
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return { data: base64(bytes), seconds: decoded.duration }
}
