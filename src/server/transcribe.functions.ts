import { queryOptions } from '@tanstack/react-query'
import { createServerFn } from '@tanstack/react-start'

import { transcribeInput } from '@/lib/voice'
import { transcribe, voiceConfigured } from './transcribe.server'

// Voice messages (see lib/voice.ts). No auth by design (see CLAUDE.md).

/** Whether the mic records voice messages (a transcriber is set up) rather
 * than using the browser's dictation. Never exposes a key. */
export const getVoiceEnabled = createServerFn({ method: 'GET' }).handler(() =>
  voiceConfigured(),
)

/** Fixed while the server runs; Settings' save refreshes it. */
export const voiceEnabledQueryOptions = queryOptions({
  queryKey: ['assistant', 'voice'],
  queryFn: () => getVoiceEnabled(),
  staleTime: Infinity,
})

/** A recording (base64 WAV) → the words said. */
export const transcribeAudio = createServerFn({ method: 'POST' })
  .validator(transcribeInput)
  .handler(async ({ data }) => ({ text: await transcribe(data) }))
