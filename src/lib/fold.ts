// Accent- and case-insensitive matching for every search box: "cancion"
// finds "Canción", "nino" finds "Niño". Pure, used in the browser and on
// the server.

/** Lower case without diacritics (é → e, ñ → n, Ü → u). */
export function fold(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// Fuzzy matching (every search box): a search word matches a text that
// contains it, or that has a word starting with something only a typo or
// two away ("tsak" finds "task", "dentst" "dentist", "bokmark"
// "bookmarks"). Short words must be exact, or everything would match.

/** The words of a search, folded. */
export function searchWords(query: string) {
  return fold(query).split(/\s+/).filter(Boolean)
}

/** Typos a search word of this length may have. */
function typosFor(length: number) {
  return length < 4 ? 0 : length < 7 ? 1 : 2
}

const WORD_CHAR = /[\p{L}\p{N}]/u

/** Edit distance (with swapped letters as one typo) between `word` and the
 * closest prefix of `text` from `start`, or more than `max`. */
function prefixDistance(
  word: string,
  text: string,
  start: number,
  max: number,
) {
  const m = word.length
  let prev2: Array<number> = []
  let prev = Array.from({ length: m + 1 }, (_, i) => i)
  let best = m
  const end = Math.min(text.length, start + m + max)
  for (let j = start + 1; j <= end; j++) {
    const t = text[j - 1]
    const cur = [j - start]
    let low = cur[0]
    for (let i = 1; i <= m; i++) {
      let d = Math.min(
        prev[i] + 1,
        cur[i - 1] + 1,
        prev[i - 1] + (word[i - 1] === t ? 0 : 1),
      )
      if (
        i > 1 &&
        j > start + 1 &&
        word[i - 1] === text[j - 2] &&
        word[i - 2] === t
      ) {
        d = Math.min(d, prev2[i - 2] + 1)
      }
      cur.push(d)
      if (d < low) low = d
    }
    if (cur[m] < best) best = cur[m]
    if (low > max) break // Every way on is already too far.
    prev2 = prev
    prev = cur
  }
  return best
}

/** How many typos `text` is from having `word` (both folded): 0 = it
 * contains it; null = not close enough. */
export function wordTypos(text: string, word: string): number | null {
  if (text.includes(word)) return 0
  const max = typosFor(word.length)
  if (!max) return null
  let best = max + 1
  for (let i = 0; i < text.length && best > 1; i++) {
    if (!WORD_CHAR.test(text[i])) continue
    if (i > 0 && WORD_CHAR.test(text[i - 1])) continue // Not a word's start.
    best = Math.min(best, prefixDistance(word, text, i, best - 1))
  }
  return best <= max ? best : null
}

/** Typos in all: every word of `words` (from `searchWords`) found in one
 * of `texts` (not folded), each where it's closest; null when a word
 * isn't anywhere near. 0 = an exact match. */
export function matchWords(texts: Array<string>, words: Array<string>) {
  const folded = texts.map(fold)
  let total = 0
  for (const word of words) {
    let best: number | null = null
    for (const text of folded) {
      const typos = wordTypos(text, word)
      if (typos !== null && (best === null || typos < best)) best = typos
      if (best === 0) break
    }
    if (best === null) return null
    total += best
  }
  return total
}

/** Whether every word of `words` is in (or close to) one of `texts`. */
export function matchesAll(texts: Array<string>, words: Array<string>) {
  return matchWords(texts, words) !== null
}
