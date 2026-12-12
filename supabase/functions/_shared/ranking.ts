// Pure ranking maths, shared by the refresh-recs function and unit tests.
import { RANKING } from './ranking-config.ts'

export type Vec = number[]

export type ShelfSignal = {
  status: 'want' | 'reading' | 'read' | 'paused' | 'dnf'
  rating: number | null
  favourite: boolean
  logged: boolean
  /** How far the bookmark is through the book, 0..1, when known. */
  progress?: number | null
}

/** How far a bookmark is through a book, 0..1, or null when the book's length is unknown. */
export function progressOf(
  page: number | null | undefined,
  pageCount: number | null | undefined,
): number | null {
  if (page == null || !pageCount || pageCount <= 0) return null
  return Math.max(0, Math.min(1, page / pageCount))
}

export function shelfWeight(
  s: ShelfSignal,
  w: Record<keyof typeof RANKING.weights, number> = RANKING.weights,
): number {
  if (s.rating !== null && s.rating <= 2) return w.lowRating
  if (s.favourite) return w.favourite
  // Gave up on it: the clearest "not for me" there is.
  const p = s.progress ?? null
  if (s.status === 'dnf') return p !== null && p >= 0.5 ? w.dnfLate : w.dnf
  if (s.status === 'paused') return p !== null && p < RANKING.earlyProgress ? w.pausedEarly : w.paused
  if (s.rating !== null && s.rating >= 4.5) return w.fiveStar
  if (s.rating !== null && s.rating >= 3.5) return w.fourStar
  if (s.rating !== null && s.rating >= 2.5) return w.threeStar
  if (s.status === 'reading' && p !== null && p >= 0.5) return w.readingFar
  if (s.status === 'reading' || s.logged) return w.readingOrLogged
  if (s.status === 'read') return w.readUnrated
  return w.want
}

export function normalize(v: Vec): Vec {
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0))
  return n === 0 ? v : v.map((x) => x / n)
}

export function cosine(a: Vec, b: Vec): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

/** Weighted average of vectors, normalised. Negative weights push away. */
export function tasteVector(items: { vec: Vec; weight: number }[]): Vec | null {
  const used = items.filter((i) => i.weight !== 0 && i.vec.length)
  if (!used.length) return null
  const dim = used[0].vec.length
  const sum: number[] = Array.from({ length: dim }, () => 0)
  for (const { vec, weight } of used) for (let d = 0; d < dim; d++) sum[d] += vec[d] * weight
  return normalize(sum)
}

export function tasteSentence(genres: string[], moods: string[]): string | null {
  if (!genres.length && !moods.length) return null
  const g = genres.length ? genres.join(', ') : 'many kinds of books'
  const m = moods.length ? ` I like ${moods.join(', ').toLowerCase()} reads.` : ''
  return `I enjoy ${g}.${m}`
}

export type Candidate = {
  id: string
  title: string
  authors: string[]
  subjects: string[]
  similarity: number
  fromFriend?: boolean
  fromVideo?: boolean
  followeesLoved?: number
}

/**
 * `fit` is the % match shown to the reader: taste similarity plus the small genre and
 * followee boosts. `score` adds the friend and video boosts on top, so in Up next those books
 * come first; among the rest, a higher score always means an equal or higher fit.
 */
export type Scored = Candidate & { score: number; fit: number; source: 'friend' | 'video' | 'taste' }

export function genreMatches(subjects: string[], genres: string[]): number {
  const subs = subjects.map((s) => s.toLowerCase())
  return genres.filter((g) => {
    const gl = g.toLowerCase()
    return subs.some((s) => s === gl || s.includes(gl))
  }).length
}

export function scoreCandidate(
  c: Candidate,
  genres: string[],
  b: Record<keyof typeof RANKING.boosts, number> = RANKING.boosts,
): Scored {
  let taste = c.similarity
  taste += Math.min(b.maxGenreBoost, genreMatches(c.subjects, genres) * b.perGenreMatch)
  if ((c.followeesLoved ?? 0) >= b.followeesLovedMin) taste += b.followeesLoved
  let score = taste
  if (c.fromFriend) score += b.friendRec
  if (c.fromVideo) score += b.videoImport
  const source = c.fromFriend ? 'friend' : c.fromVideo ? 'video' : 'taste'
  return { ...c, score, fit: fitPercent(taste), source }
}

/** Best first. */
export function byScore<T extends Scored>(items: T[]): T[] {
  return [...items].sort((a, b) => b.score - a.score)
}

/**
 * Best first, leaving out books past `maxPerAuthor` by the same author, so the list stays
 * varied without a lower match ever sitting above a higher one.
 */
export function rankWithAuthorCap<T extends Scored>(
  items: T[],
  maxPerAuthor: number = RANKING.maxPerAuthor,
): T[] {
  const perAuthor = new Map<string, number>()
  return byScore(items).filter((it) => {
    const author = (it.authors[0] ?? '').toLowerCase()
    if (!author) return true
    const n = perAuthor.get(author) ?? 0
    perAuthor.set(author, n + 1)
    return n < maxPerAuthor
  })
}

export function fitPercent(similarity: number, f: { floor: number; ceiling: number } = RANKING.fit): number {
  const x = (similarity - f.floor) / (f.ceiling - f.floor)
  // No book is a perfect match: top out at 99%.
  return Math.min(99, Math.round(Math.max(0, Math.min(1, x)) * 100))
}

export function templateReason(
  c: Scored,
  anchor: { title: string; rating: number | null; favourite: boolean } | null,
  friendName?: string,
): string {
  if (c.source === 'friend') return `${friendName || 'A friend'} recommended this for you.`
  if (c.source === 'video') return 'From a video you saved, and close to your taste.'
  if (anchor) {
    const why = anchor.favourite
      ? 'one of your favourites'
      : anchor.rating
        ? `which you rated ${anchor.rating} star${anchor.rating !== 1 ? 's' : ''}`
        : 'on your shelves'
    return `Similar to ${anchor.title}, ${why}.`
  }
  return 'Matches the genres and moods you picked.'
}

/** Title without subtitle/series noise, for spotting duplicate editions. */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .split(/[:/(]/)[0]
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/**
 * Two titles that name the same book, allowing for how catalogues differ: a subtitle or not
 * ("Raavan" / "Raavana: Enemy of Aryavarta"), a series prefix ("Ram - Scion of Ikshvaku" /
 * "Scion of Ikshvaku") and small spelling differences in transliterated names. Only use it
 * together with an author check.
 */
export function sameBookTitle(a: string, b: string): boolean {
  const ka = titleKey(a)
  const kb = titleKey(b)
  if (!ka || !kb) return false
  if (ka === kb) return true
  const [short, long] = ka.length <= kb.length ? [ka, kb] : [kb, ka]
  // A series prefix: "ram scion of ikshvaku" ends with "scion of ikshvaku".
  if (short.split(' ').length >= 2 && (long.endsWith(` ${short}`) || long.startsWith(`${short} `)))
    return true
  // Spelling: one or two letters apart in a name of 5+ letters (raavan / raavana).
  return short.length >= 5 && editDistance(ka, kb) <= (short.length >= 10 ? 2 : 1)
}

/** Keep the first (best-scored) item for each title + first author. */
export function dedupeEditions<T extends { title: string; authors: string[] }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((it) => {
    const k = `${titleKey(it.title)}|${(it.authors[0] ?? '').toLowerCase()}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
