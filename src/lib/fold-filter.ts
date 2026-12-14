import { defaultFilter } from 'cmdk'

import { fold, matchWords, searchWords } from '@/lib/fold'

/** cmdk's own fuzzy filter, ignoring accents, and forgiving typos: what it
 * doesn't find ("bokmrks") still shows, below, if every word is a typo or
 * two away (`matchWords`). Pass as a `Command`'s `filter` wherever it
 * filters by itself. */
export function foldFilter(
  value: string,
  search: string,
  keywords?: Array<string>,
) {
  const score = defaultFilter(fold(value), fold(search), keywords?.map(fold))
  if (score > 0) return score
  const typos = matchWords([value, ...(keywords ?? [])], searchWords(search))
  return typos === null ? 0 : 0.01 / (1 + typos)
}
