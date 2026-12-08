import { englishTitle, type EditionDoc } from './english.ts'

const UA = Deno.env.get('OPENLIBRARY_USER_AGENT') ?? 'SocialBook/0.1'

/** Google Books key: its own secret, or the shared Google key (Books + YouTube). */
const booksKey = () => Deno.env.get('GOOGLE_BOOKS_API_KEY') ?? Deno.env.get('GOOGLE_API_KEY')
let next = 0

/** Open Library asks for <= ~1 req/s anonymous, 3/s identified. Each call books the next slot, so
 *  parallel callers are spaced out too. */
async function olFetch(url: string, timeoutMs = 9000): Promise<Response> {
  const slot = Math.max(Date.now(), next)
  next = slot + 350
  if (slot > Date.now()) await new Promise((r) => setTimeout(r, slot - Date.now()))
  return fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  })
}

export type CatalogBook = {
  ol_work_key: string
  title: string
  authors: string[]
  subjects: string[]
  cover_url: string | null
  isbn13: string | null
  page_count: number | null
  first_published: number | null
  popularity: number
  description?: string | null
  original_title?: string | null
  foreign_only?: boolean
}

type SearchDoc = {
  key: string
  title: string
  author_name?: string[]
  subject?: string[]
  cover_i?: number
  isbn?: string[]
  number_of_pages_median?: number
  first_publish_year?: number
  edition_count?: number
  readinglog_count?: number
  editions?: { docs?: EditionDoc[] }
}

export function coverUrl(coverId?: number | null): string | null {
  return coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null
}

export function fromSearchDoc(d: SearchDoc): CatalogBook {
  // With lang=en the first edition is the best English one: show its title (see english.ts).
  const en = englishTitle(d.title, d.editions?.docs?.[0])
  return {
    ol_work_key: d.key,
    title: en.title,
    original_title: en.original_title,
    foreign_only: en.foreign_only,
    authors: (d.author_name ?? []).slice(0, 4),
    subjects: (d.subject ?? []).slice(0, 25),
    cover_url: coverUrl(d.cover_i),
    isbn13: (d.isbn ?? []).find((i) => i.length === 13) ?? null,
    page_count: d.number_of_pages_median ?? null,
    first_published: d.first_publish_year ?? null,
    popularity: d.readinglog_count ?? d.edition_count ?? 0,
  }
}

const FIELDS =
  'key,title,author_name,subject,cover_i,isbn,number_of_pages_median,first_publish_year,edition_count,readinglog_count,editions,editions.title,editions.language'

/** English editions first, so each work's editions.docs[0] is its best English edition. */
const LANG = 'lang=en'

/** English edition titles for a set of works, one request per 100. */
export async function englishEditions(keys: string[]): Promise<Map<string, EditionDoc>> {
  const out = new Map<string, EditionDoc>()
  for (let i = 0; i < keys.length; i += 100) {
    const q = `key:(${keys
      .slice(i, i + 100)
      .map((k) => `"${k}"`)
      .join(' OR ')})`
    const res = await olFetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,editions,editions.title,editions.language&${LANG}&limit=100`,
      20_000,
    ).catch(() => null)
    if (!res?.ok) continue
    const body = (await res.json()) as { docs: SearchDoc[] }
    for (const d of body.docs) if (d.editions?.docs?.[0]) out.set(d.key, d.editions.docs[0])
  }
  return out
}

export async function searchOpenLibrary(q: string, limit = 12): Promise<CatalogBook[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=${FIELDS}&${LANG}`
  const res = await olFetch(url)
  if (!res.ok) throw new Error(`Open Library search ${res.status}`)
  const body = (await res.json()) as { docs: SearchDoc[] }
  return body.docs.filter((d) => d.key && d.title).map(fromSearchDoc)
}

/** Every query word in one author name: "jeffrey archer" is Jeffrey Archer. */
export function isAuthorMatch(q: string, authors: string[]): boolean {
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2)
  return words.length > 0 && authors.some((a) => words.every((w) => a.toLowerCase().includes(w)))
}

/** An author's most-read works, for a search that is an author's name. */
export async function searchByAuthor(author: string, limit = 40): Promise<CatalogBook[]> {
  const params = new URLSearchParams({
    author,
    limit: String(limit),
    sort: 'readinglog',
    fields: FIELDS,
    lang: 'en',
  })
  const res = await olFetch(`https://openlibrary.org/search.json?${params}`, 20_000)
  if (!res.ok) throw new Error(`Open Library author search ${res.status}`)
  const body = (await res.json()) as { docs: SearchDoc[] }
  return body.docs.filter((d) => d.key && d.title).map(fromSearchDoc)
}

/**
 * An author's newest works that name a series character or the series in their people or
 * subjects ("Robert Langdon (fictional character)"): volumes too new for Gemini to know.
 */
export async function newSeriesWorks(author: string, series: string, limit = 40): Promise<CatalogBook[]> {
  const params = new URLSearchParams({
    author,
    sort: 'new',
    limit: String(limit),
    fields: `${FIELDS},person`,
    lang: 'en',
  })
  const res = await olFetch(`https://openlibrary.org/search.json?${params}`, 15_000)
  if (!res.ok) throw new Error(`Open Library author search ${res.status}`)
  const body = (await res.json()) as { docs: (SearchDoc & { person?: string[] })[] }
  const want = series
    .toLowerCase()
    .replace(/\s*series$/, '')
    .trim()
  return body.docs
    .filter((d) => d.key && d.title)
    .filter((d) => [...(d.person ?? []), ...(d.subject ?? [])].some((p) => p.toLowerCase().includes(want)))
    .map(fromSearchDoc)
    .filter((b) => !b.foreign_only)
}

/** A wide, light search (no subjects) for matching many titles at once, e.g. a whole series. */
export async function searchPool(q: string, limit = 100): Promise<CatalogBook[]> {
  const fields =
    'key,title,author_name,cover_i,isbn,number_of_pages_median,first_publish_year,edition_count,readinglog_count,editions,editions.title,editions.language'
  const res = await olFetch(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=${fields}&${LANG}`,
    20_000,
  )
  if (!res.ok) throw new Error(`Open Library search ${res.status}`)
  const body = (await res.json()) as { docs: SearchDoc[] }
  return body.docs.filter((d) => d.key && d.title).map(fromSearchDoc)
}

export async function searchByTitleAuthor(title: string, author?: string, limit = 3): Promise<CatalogBook[]> {
  const params = new URLSearchParams({ title, limit: String(limit), fields: FIELDS, lang: 'en' })
  if (author) params.set('author', author)
  const res = await olFetch(`https://openlibrary.org/search.json?${params}`)
  if (!res.ok) throw new Error(`Open Library search ${res.status}`)
  const body = (await res.json()) as { docs: SearchDoc[] }
  return body.docs.filter((d) => d.key && d.title).map(fromSearchDoc)
}

/** Work record: description and subjects. */
export async function fetchWork(
  workKey: string,
): Promise<{ description: string | null; subjects: string[] }> {
  // Open Library is often slow; a timeout just means "no details" so Google Books can fill in.
  const res = await olFetch(`https://openlibrary.org${workKey}.json`).catch(() => null)
  if (!res?.ok) return { description: null, subjects: [] }
  const w = (await res.json()) as { description?: string | { value: string }; subjects?: string[] }
  const description = typeof w.description === 'string' ? w.description : (w.description?.value ?? null)
  return { description, subjects: (w.subjects ?? []).slice(0, 25) }
}

/** Google Books fallback for a missing cover or description (optional key). */
export async function googleBooksFill(
  title: string,
  author?: string,
): Promise<{ google_volume_id: string; description: string | null; cover_url: string | null } | null> {
  const key = booksKey()
  if (!key) return null
  const q = `intitle:${title}${author ? `+inauthor:${author}` : ''}`
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=1&key=${key}`,
  )
  if (!res.ok) return null
  const body = await res.json()
  const v = body.items?.[0]
  if (!v) return null
  return {
    google_volume_id: v.id,
    description: v.volumeInfo?.description ?? null,
    cover_url: v.volumeInfo?.imageLinks?.thumbnail?.replace('http://', 'https://') ?? null,
  }
}

/**
 * Google Books search as a last fallback when Open Library has no record. Needs GOOGLE_BOOKS_API_KEY or GOOGLE_API_KEY
 * (keyless requests have no quota). Records are keyed `gb:<volume id>` in ol_work_key.
 */
export async function googleBooksSearch(title: string, author?: string, limit = 5): Promise<CatalogBook[]> {
  const key = booksKey()
  if (!key) return []
  const q = `intitle:${title}${author ? `+inauthor:${author}` : ''}`
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${limit}&printType=books&key=${key}`,
    { signal: AbortSignal.timeout(9000) },
  )
  if (!res.ok) throw new Error(`Google Books ${res.status}`)
  type Vol = {
    id: string
    volumeInfo?: {
      title?: string
      subtitle?: string
      authors?: string[]
      categories?: string[]
      description?: string
      pageCount?: number
      publishedDate?: string
      imageLinks?: { thumbnail?: string }
      industryIdentifiers?: { type: string; identifier: string }[]
    }
  }
  const body = (await res.json()) as { items?: Vol[] }
  return (body.items ?? [])
    .filter((v) => v.volumeInfo?.title && v.volumeInfo.authors?.length)
    .map((v) => {
      const i = v.volumeInfo!
      return {
        ol_work_key: `gb:${v.id}`,
        title: i.subtitle && i.title!.length < 40 ? `${i.title}: ${i.subtitle}` : i.title!,
        authors: i.authors!.slice(0, 4),
        subjects: (i.categories ?? []).slice(0, 10),
        cover_url: i.imageLinks?.thumbnail?.replace('http://', 'https://') ?? null,
        isbn13: i.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? null,
        page_count: i.pageCount ?? null,
        first_published: Number(i.publishedDate?.slice(0, 4)) || null,
        popularity: 0,
        description: i.description ?? null,
      }
    })
}

/** Open Library's weekly trending works (what people are adding to reading logs). */
export async function trendingOpenLibrary(limit = 20): Promise<CatalogBook[]> {
  const res = await olFetch(`https://openlibrary.org/trending/weekly.json?limit=${limit * 2}`)
  if (!res.ok) throw new Error(`Open Library trending ${res.status}`)
  const body = (await res.json()) as { works: SearchDoc[] }
  const works = body.works.filter((d) => d.key && d.title && d.cover_i)
  // The trending feed has no editions: look up each work's English edition title.
  const en = await englishEditions(works.map((w) => w.key))
  return works
    .map((d) => fromSearchDoc({ ...d, editions: en.has(d.key) ? { docs: [en.get(d.key)!] } : undefined }))
    .filter((b) => !b.foreign_only)
    .slice(0, limit)
}

// Textbooks and exam guides top the raw "new" lists; keep to books people read for pleasure.
const NOT_READING = /question bank|exam|cbse|workbook|textbook|study guide|class \d+|solutions|edition \d{4}/i

/** Popular books first published this year or last, in English, with a cover. */
export async function newReleasesOpenLibrary(
  limit = 20,
  year = new Date().getUTCFullYear(),
): Promise<CatalogBook[]> {
  const q = `first_publish_year:[${year - 1} TO ${year}] language:eng`
  const res = await olFetch(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&sort=readinglog&limit=${limit * 3}&fields=${FIELDS}&${LANG}`,
  )
  if (!res.ok) throw new Error(`Open Library new releases ${res.status}`)
  const body = (await res.json()) as { docs: SearchDoc[] }
  return body.docs
    .filter((d) => d.key && d.title && d.cover_i && !NOT_READING.test(d.title))
    .map(fromSearchDoc)
    .slice(0, limit)
}

/** The series fields printed on a work's editions ("Jack Reacher #12"), English ones first. */
export async function editionSeries(workKey: string, limit = 60): Promise<string[]> {
  const res = await olFetch(`https://openlibrary.org${workKey}/editions.json?limit=${limit}`, 15_000).catch(
    () => null,
  )
  if (!res?.ok) return []
  const body = (await res.json()) as { entries?: { series?: string[]; languages?: { key: string }[] }[] }
  const english = (e: { languages?: { key: string }[] }) =>
    !e.languages?.length || e.languages.some((l) => l.key === '/languages/eng')
  return (body.entries ?? []).filter(english).flatMap((e) => e.series ?? [])
}
