// The same rules as public.book_dedupe_key / book_is_junk (migration 20261205001600), for
// rows that are inserted together and so cannot see each other in the database trigger.

export function dedupeKey(title: string, authors: string[] | null | undefined): string | null {
  const t = (title ?? '')
    .toLowerCase()
    .split(':')[0]
    .split('(')[0]
    .split('[')[0]
    .split(' / ')[0]
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  if (!t) return null
  // "Paulo Coelho (Author)" is Coelho: drop any bracketed role first.
  const surname = (authors?.[0] ?? '')
    .toLowerCase()
    .replace(/\s*[([].*$/, '')
    .trim()
    .replace(/^.*\s/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
  return `${t}|${surname}`
}

const JUNK = new RegExp(
  [
    '\\[adaptation\\]',
    '\\[collection/set\\]',
    '\\(adaptation\\)',
    '\\(series\\)',
    '^novels \\(',
    '^short stories \\(',
    '^complete works',
    '\\(\\w+ edition\\)',
    'box(ed)? set',
    '\\bposter\\b',
    '\\bannual \\d{4}',
    '\\bbooks? \\d+\\s*[-–]\\s*\\d+',
    '\\bstudy guide\\b',
    '\\bsparknotes\\b',
    '\\bcliffs ?notes\\b',
    '^summary of\\b',
    '^summary\\b',
    '\\bsummary (and|&) (analysis|review)\\b',
    '\\bworkbook\\b',
    '\\btracker\\b',
    '^resumen de\\b',
    '\\bsummary & analysis\\b',
    '\\bactivity book\\b',
    '\\bcolou?ring book\\b',
    '\\bpos pack\\b',
    ' / ',
  ].join('|'),
  'i',
)

const JUNK_AUTHOR =
  /^book summary$|booknation|sapiens editorial|warner bros|^instaread|^quickread|^readtrepreneur|^key notes$|^summary station|^bright summaries|^unknown$|^anonymous$/i

/** Omnibus, adaptation, summary and authorless records: not the book a reader means. */
export function isJunk(title: string, authors: string[] | null | undefined): boolean {
  if (!authors?.length) return true
  return JUNK.test(title ?? '') || JUNK_AUTHOR.test(authors[0] ?? '')
}

/** Drop junk records and keep the first record for each dedupe key. */
export function dedupeBooks<T extends { title: string; authors: string[] }>(books: T[]): T[] {
  const seen = new Set<string>()
  return books.filter((b) => {
    if (isJunk(b.title, b.authors)) return false
    const k = dedupeKey(b.title, b.authors)
    if (!k) return true
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
