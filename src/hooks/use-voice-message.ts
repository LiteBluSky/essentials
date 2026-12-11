import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { toast } from '@/components/ui/toast'
import {
  MAX_AUDIO_SECONDS,
  isAudioFile,
  speechLanguage,
  toWav,
} from '@/lib/voice'
import { stopSpeaking, unlockSpeech } from '@/lib/speech'
import {
  transcribeAudio,
  voiceEnabledQueryOptions,
} from '@/server/transcribe.functions'
import { useJarvis } from '@/stores/jarvis'

const subscribe = () => () => {}

function canRecord() {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder !== 'undefined' &&
    // Missing over plain http (not localhost): the mic needs a secure origin.
    !!(navigator as { mediaDevices?: MediaDevices }).mediaDevices
  )
}

function micError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone is blocked. Allow it for this site (it needs https or localhost).'
  }
  if (name === 'NotFoundError') return 'No microphone found.'
  if (name === 'NotReadableError') {
    return 'The microphone is in use by another app.'
  }
  return error instanceof Error ? error.message : String(error)
}

/** `text` with `more` after it (a space between). */
export function appendText(text: string, more: string) {
  const before = text.trimEnd()
  return before ? `${before} ${more}` : more
}

export type VoiceState = 'idle' | 'recording' | 'transcribing'

/**
 * Voice messages in a Jarvis box (lib/voice.ts): `start` records from the
 * mic, `finish` stops and transcribes it, then `onTranscript` gets the
 * words (the box sends them as the user's message); `cancel` drops it.
 * Audio files (voice memos) given to `takeAudio` are transcribed into the
 * draft's text instead (not sent). `supported` is false without a
 * transcriber (Settings → Voice messages) or a browser that can record:
 * the mic dictates with the browser's speech recognition then.
 */
export function useVoiceMessage({
  draftKey,
  onTranscript,
}: {
  /** The box's draft: a transcript that comes back after the box is gone
   * (another app) is put there instead of lost. */
  draftKey: string
  onTranscript: (text: string) => void
}) {
  const { data: enabled = false } = useQuery(voiceEnabledQueryOptions)
  const browserCan = useSyncExternalStore(subscribe, canRecord, () => false)
  const supported = enabled && browserCan

  const [state, setState] = useState<VoiceState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [files, setFiles] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const discard = useRef(false)
  /** Bumped by `cancel`: a start or transcription from before it is
   * dropped. */
  const session = useRef(0)
  const mounted = useRef(true)
  const latest = useRef(onTranscript)
  latest.current = onTranscript

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      // Leaving mid-recording: let go of the mic, keep nothing.
      discard.current = true
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  }, [])

  const failed = (title: string, error: unknown) =>
    toast.add({
      title,
      description: error instanceof Error ? error.message : String(error),
      type: 'error',
    })

  /** The draft's text plus `text` (when the box isn't there to send it). */
  const intoDraft = (text: string) => {
    const { drafts, setDraft } = useJarvis.getState()
    setDraft(draftKey, { text: appendText(drafts[draftKey]?.text ?? '', text) })
  }

  const transcribe = async (audio: Blob, name?: string) => {
    const wav = await toWav(audio, name)
    const { text } = await transcribeAudio({
      data: { ...wav, language: speechLanguage() },
    })
    return text
  }

  /** Starts recording; resolves false when it couldn't (no mic…). */
  const start = async (): Promise<boolean> => {
    if (!supported || recorder.current) return false
    stopSpeaking()
    const run = session.current
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      failed("Couldn't record", new Error(micError(error)))
      return false
    }
    // Gone, or cancelled while the mic was being asked for.
    if (!mounted.current || session.current !== run) {
      for (const track of stream.getTracks()) track.stop()
      return false
    }
    const rec = new MediaRecorder(stream)
    const chunks: Array<Blob> = []
    const began = Date.now()
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - began) / 1000
      setSeconds(elapsed)
      // Long enough: it stops (and is sent) by itself.
      if (elapsed >= MAX_AUDIO_SECONDS && rec.state === 'recording') {
        rec.stop()
      }
    }, 250)
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    rec.onstop = () => {
      window.clearInterval(timer)
      for (const track of stream.getTracks()) track.stop()
      recorder.current = null
      if (discard.current || !chunks.length) {
        if (mounted.current) setState('idle')
        return
      }
      if (mounted.current) setState('transcribing')
      const audio = new Blob(chunks, { type: rec.mimeType })
      const cancelled = () => session.current !== run
      void transcribe(audio)
        .then((text) => {
          if (cancelled()) return
          if (mounted.current) latest.current(text)
          else intoDraft(text)
        })
        .catch((error: unknown) => {
          if (!cancelled()) failed("Couldn't transcribe that", error)
        })
        .finally(() => {
          if (mounted.current && !cancelled()) setState('idle')
        })
    }
    discard.current = false
    recorder.current = rec
    setSeconds(0)
    setState('recording')
    rec.start()
    return true
  }

  /** Stops recording and sends it to be transcribed. */
  const finish = () => {
    // The tap that sends it: lets the answer be read aloud later.
    unlockSpeech()
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  /** Drops it all: a start still asking for the mic, the recording, or
   * its transcription on the way (its text is thrown away). */
  const cancel = () => {
    session.current++
    discard.current = true
    if (recorder.current?.state === 'recording') recorder.current.stop()
    else setState('idle')
  }

  /** Transcribes the audio files among `list` into the draft's text and
   * returns the others (to attach as usual). */
  const takeAudio = (list: Iterable<File>): Array<File> => {
    const all = [...list]
    if (!supported) return all
    for (const file of all.filter(isAudioFile)) {
      setFiles((n) => n + 1)
      void transcribe(file, file.name)
        .then(intoDraft)
        .catch((error: unknown) =>
          failed(`Couldn't transcribe ${file.name}`, error),
        )
        .finally(() => setFiles((n) => n - 1))
    }
    return all.filter((file) => !isAudioFile(file))
  }

  return {
    supported,
    state: files > 0 && state === 'idle' ? ('transcribing' as const) : state,
    recording: state === 'recording',
    seconds,
    start,
    finish,
    cancel,
    takeAudio,
  }
}

export type VoiceMessage = ReturnType<typeof useVoiceMessage>
