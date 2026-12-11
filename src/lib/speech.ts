import { plainReferences } from '@/lib/references'

// Jarvis reads its answer aloud, with the browser's own voice
// (`speechSynthesis`; nothing is sent anywhere by the app itself), but only
// for a message the user started by voice (a voice message or dictation).
// On or off per browser (Settings → Voice messages: "Read answers aloud",
// localStorage `jarvis:speak`; on by default). Esc, Stop, a new recording
// or a new message cuts it off.

const STORAGE_KEY = 'jarvis:speak'
/** At most this much of an answer is read (a report isn't read out). */
export const MAX_SPOKEN_CHARS = 1500

const listeners = new Set<() => void>()

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Whether answers to voice messages are read aloud (this browser). */
export function speakAnswers() {
  if (!speechSupported()) return false
  return localStorage.getItem(STORAGE_KEY) !== 'off'
}

export function setSpeakAnswers(on: boolean) {
  localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  if (!on) stopSpeaking()
  for (const listener of listeners) listener()
}

export function subscribeSpeakAnswers(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Called during the tap / key press that sends a voice message: browsers
 * (iOS Safari) only let speech start from a user gesture, and the answer
 * comes seconds later, so an empty utterance unlocks it now.
 */
export function unlockSpeech() {
  if (!speakAnswers()) return
  stopSpeaking()
  // Chrome loads its voices lazily: asking now has them ready for later.
  speechSynthesis.getVoices()
  speechSynthesis.speak(new SpeechSynthesisUtterance(''))
}

/** Stops whatever is being read. */
export function stopSpeaking() {
  if (!speechSupported()) return
  current?.stop()
  speechSynthesis.cancel()
}

/** The voice for the browser's language: a natural one when there is. */
function pickVoice(lang: string) {
  const voices = speechSynthesis.getVoices()
  const base = lang.toLowerCase().split('-')[0]
  const matching = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(base),
  )
  const exact = matching.filter(
    (v) => v.lang.toLowerCase() === lang.toLowerCase(),
  )
  for (const list of [exact, matching]) {
    const natural = list.find((v) => /natural|neural|online/i.test(v.name))
    if (natural) return natural
    const fallback = list.find((v) => v.default) ?? list.at(0)
    if (fallback) return fallback
  }
  return undefined
}

/** One markdown line as words to say ('' = nothing to say). */
export function spokenLine(line: string) {
  return (
    plainReferences(line)
      // @Name → Name (not an email's @)
      .replace(/(^|\s)@(?=\S)/g, '$1')
      // Images, then links: their text.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // Bare URLs aren't read.
      .replace(/https?:\/\/\S+/g, '')
      // Headings, quotes, list markers and checkboxes.
      .replace(/^\s*(#{1,6}\s+|>\s*)+/, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')
      // Emphasis, inline code, strikethrough.
      .replace(/(\*\*|__|\*|_|~~|`)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** A sentence ends here: . ! ? (or …) followed by a space. */
const SENTENCE_END = /[.!?…]["')\]]?\s/g

/**
 * Reads an answer as it streams in: `push` each piece of text, `end` once
 * it's all in (the rest is read), `stop` to drop it. Each finished
 * sentence is queued at once, so it starts talking before the answer is
 * done (and short utterances dodge Chrome cutting long ones off).
 */
export type Speaker = {
  push: (text: string) => void
  end: () => void
  stop: () => void
}

let current: Speaker | null = null

/** A speaker, or one that does nothing when reading aloud is off. */
export function createSpeaker(): Speaker {
  if (!speakAnswers()) return { push() {}, end() {}, stop() {} }
  current?.stop()
  const lang = navigator.language
  const voice = pickVoice(lang)
  let buffer = ''
  let inFence = false
  let spoken = 0
  let stopped = false

  const say = (text: string) => {
    if (stopped || !text || spoken >= MAX_SPOKEN_CHARS) return
    spoken += text.length
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = voice?.lang ?? lang
    if (voice) utterance.voice = voice
    speechSynthesis.speak(utterance)
    watchEscape()
  }

  /** A whole line: code blocks and table rows are left out. */
  const line = (raw: string) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence
      return
    }
    if (inFence || /^\s*\|/.test(raw)) return
    say(spokenLine(raw))
  }

  /** Finished sentences of the line still coming in. */
  const sentences = () => {
    if (inFence || /^\s*(\||```|~~~)/.test(buffer)) return
    let cut = -1
    for (const match of buffer.matchAll(SENTENCE_END)) {
      cut = match.index + match[0].length
    }
    if (cut < 0) return
    const done = buffer.slice(0, cut)
    // The line's marker (a heading's #, a list's -) only once.
    buffer = buffer.slice(cut)
    say(spokenLine(done))
  }

  const speaker: Speaker = {
    push(text) {
      if (stopped) return
      buffer += text
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const each of lines) line(each)
      sentences()
    },
    end() {
      if (stopped) return
      line(buffer)
      buffer = ''
      if (current === speaker) current = null
    },
    stop() {
      if (stopped) return
      stopped = true
      buffer = ''
      speechSynthesis.cancel()
      if (current === speaker) current = null
    },
  }
  current = speaker
  return speaker
}

/** Reads a whole text (the Ask field's answer). */
export function speak(text: string) {
  const speaker = createSpeaker()
  speaker.push(text)
  speaker.end()
}

let escapeWatched = false
/** Esc stops the reading (and only that) while it talks. */
function watchEscape() {
  if (escapeWatched) return
  escapeWatched = true
  const onKeyDown = (e: KeyboardEvent) => {
    if (!speechSynthesis.speaking && !speechSynthesis.pending) {
      done()
      return
    }
    if (e.key !== 'Escape' || e.defaultPrevented) return
    e.preventDefault()
    stopSpeaking()
    done()
  }
  const done = () => {
    escapeWatched = false
    document.removeEventListener('keydown', onKeyDown, true)
  }
  document.addEventListener('keydown', onKeyDown, true)
}
