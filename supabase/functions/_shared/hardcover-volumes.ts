// Choosing Hardcover's records for a series' volumes. Pure functions, used by hardcover.ts and tests.

export type HcVolume = {
  position: number
  bookId: number
  title: string
  year: number | null
  isbn13: string | null
  authors: string[]
  /** A numbered novel of the series, not a novella, story, script or companion. */
  main: boolean
}
export type HcSeries = {
  id: number
  name: string
  author: string | null
  authorId: number | null
  completed: boolean | null
  volumes: HcVolume[]
}

export type Entry = {
  position: number | null
  featured: boolean
  book: {
    id: number
    title: string
    canonical_id: number | null
    compilation: boolean | null
    book_category_id?: number | null
    release_year: number | null
    default_physical_edition: { isbn_13: string | null; language: { code3: string } | null } | null
    contributions: { author: { name: string } | null }[]
  }
}

const NOISE =
  /\b(unabridged|audiobook|audio cd|paperback|hardcover|box ?(ed )?sets?|complete set|collection|omnibus|coming soon|sampler|preview)\b|\bby [A-Z][a-z]+ [A-Z]/i
const nonEnglish = (t: string) => /[^\t\n\r -~’–—é]/.test(t)
// Hardcover book categories: 1 Book, 2 Novella, 3 Short Story, 4 Graphic Novel, 7 Poetry,
// 8 Collection, 12 Script, 16 Sampler ... Graphic novels, collections and samplers are other
// editions, not volumes; novellas, stories and scripts are volumes outside the main count.
const SKIP_CATEGORY = new Set([4, 5, 6, 8, 13, 14, 15, 16, 17])
const SIDE_CATEGORY = new Set([2, 3, 7, 12])

/**
 * "The Enemy: A Jack Reacher Novel" -> "The Enemy"; "Harry Potter and the Cursed Child - Parts One
 * & Two by J.K. Rowling" -> "Harry Potter and the Cursed Child"; "8. Title" -> "Title".
 */
export const cleanTitle = (t: string) =>
  t
    .replace(/^\s*#?\d{1,3}\s*[.:)-]\s+/, '')
    .replace(/\s+by\s+[A-Z][\w.'-]*(\s+[A-Z][\w.'-]*){1,3}\s*$/, '')
    .replace(/\s*[-–—:,]\s*parts? (one|1)\s*(&|and)\s*(two|2)\b.*$/i, '')
    .replace(/\s*[:(]\s*(a|an|the)?\s*[^:()]*\b(novel|thriller|mystery|book \d+|#\d+)\)?\s*$/i, '')
    .replace(/\s*\([^)]*#\s*\d+[^)]*\)\s*$/, '')
    .trim()

/** Choose one record per place: English, the main record, not a set or an audiobook, earliest. */
export function pickVolumes(entries: Entry[]): HcVolume[] {
  const byPos = new Map<number, Entry[]>()
  for (const e of entries) {
    if (e.position === null || e.position <= 0) continue
    if (SKIP_CATEGORY.has(e.book.book_category_id ?? 1)) continue
    byPos.set(e.position, [...(byPos.get(e.position) ?? []), e])
  }
  const out: HcVolume[] = []
  for (const [position, list] of byPos) {
    const score = (e: Entry) => {
      const lang = e.book.default_physical_edition?.language?.code3
      return (
        (e.book.canonical_id === null ? 8 : 0) +
        (lang === 'eng' ? 4 : lang ? -8 : 0) +
        (e.featured ? 2 : 0) +
        (nonEnglish(e.book.title) ? -10 : 0) +
        (NOISE.test(e.book.title) ? -6 : 0) +
        (/[,/&] /.test(e.book.title) && e.book.compilation ? -4 : 0)
      )
    }
    const best = list
      .filter((e) => !nonEnglish(e.book.title))
      .filter((e) => {
        const lang = e.book.default_physical_edition?.language?.code3
        return !lang || lang === 'eng'
      })
      .sort((a, b) => score(b) - score(a) || (a.book.release_year ?? 9999) - (b.book.release_year ?? 9999))[0]
    if (!best || score(best) < 0) continue
    out.push({
      position,
      bookId: best.book.id,
      title: cleanTitle(best.book.title),
      year: best.book.release_year,
      isbn13: best.book.default_physical_edition?.isbn_13 ?? null,
      main:
        Number.isInteger(position) &&
        !SIDE_CATEGORY.has(best.book.book_category_id ?? 1) &&
        !(best.book.compilation && /[,/&] /.test(best.book.title)),
      authors: best.book.contributions.map((c) => c.author?.name).filter((n): n is string => Boolean(n)),
    })
  }
  return out.sort((a, b) => a.position - b.position)
}
