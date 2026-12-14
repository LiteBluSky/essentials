import { useSyncExternalStore } from 'react'

import { plainReferences } from '@/lib/references'

// Jarvis reads its answer aloud, with the browser's own voice
// (`speechSynthesis`; nothing is sent anywhere by the app itself), but only
// for a message the user started by voice (a voice message or dictation).
// On or off per browser (Settings → Voice messages: "Read answers aloud",
// localStorage `jarvis:speak`; on by default). Esc, Stop, a new recording
// or a new message cuts it off.

const STORAGE_KEY = 'jarvis:speak'
const RATE_KEY = 'jarvis:speak-rate'
/** The reading speed: 1 = the voice's normal pace. */
export const SPEECH_RATE = { min: 0.5, max: 2, step: 0.1, default: 1 }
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

/** How fast answers are read (this browser), `SPEECH_RATE` bounds. */
export function speechRate() {
  if (typeof window === 'undefined') return SPEECH_RATE.default
  const rate = Number(localStorage.getItem(RATE_KEY))
  return rate >= SPEECH_RATE.min && rate <= SPEECH_RATE.max
    ? rate
    : SPEECH_RATE.default
}

export function setSpeechRate(rate: number) {
  localStorage.setItem(RATE_KEY, String(rate))
  for (const listener of listeners) listener()
}

/** A short sample at the current speed (Settings, after moving it). */
export function previewSpeech() {
  if (!speakAnswers()) return
  speak(
    browserLanguage() === 'es'
      ? 'Así leeré mis respuestas.'
      : 'This is how I will read my answers.',
  )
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
  setQueued(null)
}

// What's being read right now, for the EQ pill (`SpeakingIndicator`): the
// utterances queued and not finished (kept here too, so Chrome doesn't
// garbage-collect one and never fire its `end`). Browsers don't reliably
// fire `end` / `error` on a cancel, so stopping clears it, and a poll
// clears it if the engine went quiet without saying so.
const queued = new Set<SpeechSynthesisUtterance>()
const speakingListeners = new Set<() => void>()
let poll: ReturnType<typeof setInterval> | undefined

function setQueued(utterance: SpeechSynthesisUtterance | null, add = false) {
  const before = queued.size > 0
  if (!utterance) queued.clear()
  else if (add) queued.add(utterance)
  else queued.delete(utterance)
  const now = queued.size > 0
  if (now && !poll) {
    poll = setInterval(() => {
      if (!speechSynthesis.speaking && !speechSynthesis.pending) setQueued(null)
    }, 1000)
  } else if (!now && poll) {
    clearInterval(poll)
    poll = undefined
  }
  if (before !== now) for (const listener of speakingListeners) listener()
}

function subscribeSpeaking(listener: () => void) {
  speakingListeners.add(listener)
  return () => speakingListeners.delete(listener)
}

/** Whether Jarvis is reading something aloud right now. */
export function useSpeaking() {
  return useSyncExternalStore(
    subscribeSpeaking,
    () => queued.size > 0,
    () => false,
  )
}

/** The languages answers are read in. */
export type SpokenLanguage = 'en' | 'es'

/** Words that give each language away (its commonest words). */
const COMMON: Record<SpokenLanguage, Set<string>> = {
  en: new Set(
    'the and is are you your to of it that in for with this have was what on be not i will can there done'.split(
      ' ',
    ),
  ),
  es: new Set(
    'el la los las de que y en un una es por para con no tu tus lo se del al está como más pero hay te mi muy ya también tienes listo he'.split(
      ' ',
    ),
  ),
}

/**
 * Whether a text is English or Spanish, or null when it can't tell (too
 * short, or a tie): by their common words, plus Spanish's own letters
 * (ñ ¿ ¡ and accented vowels, each counting double).
 */
export function detectLanguage(text: string): SpokenLanguage | null {
  const lower = text.toLowerCase()
  let en = 0
  let es = 2 * (lower.match(/[ñ¿¡áéíóú]/g)?.length ?? 0)
  for (const word of lower.match(/\p{L}+/gu) ?? []) {
    if (COMMON.en.has(word)) en++
    if (COMMON.es.has(word)) es++
  }
  if (Math.max(en, es) < 2 || en === es) return null
  return en > es ? 'en' : 'es'
}

/** The browser's language when it's one of them, else English. */
function browserLanguage(): SpokenLanguage {
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}

/** A voice for language `base` (`es`): in one of the browser's own
 * regions (es-ES over es-MX) when there is, a natural one first. */
function pickVoice(base: string) {
  const norm = (lang: string) => lang.toLowerCase().replace('_', '-')
  const matching = speechSynthesis
    .getVoices()
    .filter((v) => norm(v.lang).split('-')[0] === base)
  const preferred = navigator.languages.map(norm)
  const regional = matching.filter((v) => preferred.includes(norm(v.lang)))
  for (const list of [regional, matching]) {
    const natural = list.find((v) => /natural|neural|online/i.test(v.name))
    if (natural) return natural
    const fallback = list.find((v) => v.default) ?? list.at(0)
    if (fallback) return fallback
  }
  return undefined
}

/** The browser's own language for `base` (`es` → `es-ES`), else `base`. */
function regionOf(base: string) {
  return (
    navigator.languages.find(
      (lang) => lang.toLowerCase().split('-')[0] === base,
    ) ?? base
  )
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

/**
 * A speaker, or one that does nothing when reading aloud is off. Each
 * sentence is read in an English or Spanish voice, whichever it's in
 * (`detectLanguage`); one too short to tell keeps the last one, starting from the language of
 * `hint` (what the user said: the answer is usually in it), else the
 * browser's.
 */
export function createSpeaker(hint = ''): Speaker {
  if (!speakAnswers()) return { push() {}, end() {}, stop() {} }
  current?.stop()
  let lang = detectLanguage(hint) ?? browserLanguage()
  let buffer = ''
  let inFence = false
  let spoken = 0
  let stopped = false

  const say = (text: string) => {
    if (stopped || !text || spoken >= MAX_SPOKEN_CHARS) return
    spoken += text.length
    lang = detectLanguage(text) ?? lang
    const voice = pickVoice(lang)
    const utterance = new SpeechSynthesisUtterance(text)
    // No voice for it here: the language alone lets the browser pick one.
    utterance.lang = voice?.lang ?? regionOf(lang)
    utterance.rate = speechRate()
    if (voice) utterance.voice = voice
    utterance.onend = utterance.onerror = () => setQueued(utterance)
    setQueued(utterance, true)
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
      setQueued(null)
      if (current === speaker) current = null
    },
  }
  current = speaker
  return speaker
}

/** Reads a whole text (the Ask field's answer). */
export function speak(text: string, hint = '') {
  const speaker = createSpeaker(hint)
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
