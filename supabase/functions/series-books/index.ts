// POST {name} -> the books in a named series, in order, matched to the catalogue.
// A verified series in `series`/`book_series` (loaded from Wikidata) answers directly.
// Otherwise Gemini lists the volumes (public knowledge only; nothing about the user is sent),
// Open Library supplies the book records, and the result is cached in series_cache and saved
// to `series` as unverified (source 'gemini') so a verified source can replace it later.
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import {
  googleBooksSearch,
  newSeriesWorks,
  searchByTitleAuthor,
  searchPool,
  type CatalogBook,
} from '../_shared/openlibrary.ts'
import { isJunk } from '../_shared/dedupe.ts'
import { logMiss } from '../_shared/misses.ts'
import { mayBeForeign } from '../_shared/english.ts'
import { sameBookTitle } from '../_shared/ranking.ts'

const MAX_BOOKS = 60

type Listed = {
  found: boolean
  series: string
  author?: string
  catalog_author?: string
  books: { position: number; title: string }[]
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    series: { type: 'STRING' },
    author: { type: 'STRING' },
    catalog_author: { type: 'STRING' },
    books: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { position: { type: 'NUMBER' }, title: { type: 'STRING' } },
        required: ['position', 'title'],
      },
    },
  },
  required: ['found', 'series', 'books'],
}

const prompt = (name: string) =>
  `The user typed the name of a book series: "${name}".\n` +
  'Identify the best-known book series with that name. Return its full name, the author as credited on the ' +
  `covers, and the books of the main series in reading order (at most ${MAX_BOOKS}), each with its position ` +
  'and its English title exactly as published. If the credited author is a pen name or a character, put the ' +
  'real author used by library catalogues in catalog_author. Leave out companion books, box sets and graphic-novel ' +
  'adaptations. Only list books you are sure exist. If no book series matches, return found=false and no books.'

const keyOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

type Db = ReturnType<typeof serviceClient>
type Row = { id: string; title: string; authors: string[] }

/** Ways to look a volume up: the whole title, the name before a colon, and the subtitle. */
function titleVariants(title: string): string[] {
  const [main, ...rest] = title.split(':')
  return [...new Set([title, main, rest.join(':')].map((t) => t.trim()).filter((t) => t.length >= 3))]
}

/**
 * Our own catalogue first (70k popular books), allowing for spelling and subtitle differences;
 * then Open Library; then Google Books when a key is set.
 */
async function findVolume(
  db: Db,
  title: string,
  byPerson: (authors: string[]) => boolean,
  author: string | undefined,
): Promise<string | null> {
  for (const q of titleVariants(title)) {
    const { data } = await db.rpc('search_books', { p_query: q, p_limit: 8 }).select('id,title,authors')
    const hit = ((data ?? []) as Row[]).find((r) => sameBookTitle(r.title, title) && byPerson(r.authors))
    if (hit) return hit.id
  }
  // Spelling differences that text search misses: compare against every book by the author.
  const surname = author?.trim().split(/\s+/).pop()
  if (surname && surname.length >= 3) {
    const { data } = await db.rpc('books_by_author', { p_name: surname, p_limit: 300 })
    const hit = ((data ?? []) as Row[]).find((r) => sameBookTitle(r.title, title) && byPerson(r.authors))
    if (hit) return hit.id
  }
  let pick: CatalogBook | undefined
  try {
    for (const q of titleVariants(title)) {
      const remote = await searchByTitleAuthor(q, author, 5)
      pick = remote.find((r) => sameBookTitle(r.title, title) && byPerson(r.authors))
      if (pick) break
    }
  } catch (e) {
    console.warn('open library lookup failed', title, e)
  }
  if (!pick) {
    try {
      const g = await googleBooksSearch(title, author)
      pick = g.find((r) => sameBookTitle(r.title, title) && byPerson(r.authors))
    } catch (e) {
      console.warn('google books lookup failed', title, e)
    }
  }
  if (!pick) return null
  const [saved] = (await upsertBooks(db, [pick], 0)) as { id: string }[]
  return saved?.id ?? null
}

type Volume = { position: number; title: string; book_id: string | null }

/**
 * Gemini sometimes gets a title wrong ("Next of Kin" for William Warwick 5, "Next in Line"),
 * so no catalogue finds it. Fill such a gap from the series' own search results: a book by the
 * series author first published after the volume before it and before the volume after it.
 * Renames the volume to the real title. Returns true if anything changed.
 */
async function fillGaps(
  db: Db,
  series: string,
  rows: Volume[],
  byPerson: (authors: string[]) => boolean,
  pool?: CatalogBook[],
): Promise<boolean> {
  const missing = rows.filter((r) => !r.book_id)
  const foundIds = rows.map((r) => r.book_id).filter((id): id is string => Boolean(id))
  if (!missing.length || !foundIds.length) return false
  const { data: found } = await db.from('books').select('id,first_published').in('id', foundIds)
  const year = new Map((found ?? []).map((b) => [b.id as string, b.first_published as number | null]))
  const yearAt = (r: Volume) => (r.book_id ? (year.get(r.book_id) ?? null) : null)
  if (!pool) {
    try {
      pool = await searchPool(series, 100)
    } catch (e) {
      console.warn('series pool search failed', e)
      return false
    }
  }
  // Our records sometimes lack a year: take it from the matching search result instead.
  for (const r of rows) {
    if (!r.book_id || year.get(r.book_id)) continue
    const y = pool.find((p) => p.first_published && byPerson(p.authors) && sameBookTitle(p.title, r.title))
    if (y) year.set(r.book_id, y.first_published)
  }
  const seriesKey = keyOf(series)
  const known = rows.filter((r) => r.book_id).map((r) => r.title)
  const used = new Set<string>()
  const candidates = pool.filter(
    (p) =>
      p.first_published &&
      byPerson(p.authors) &&
      !isJunk(p.title, p.authors) &&
      !keyOf(p.title).includes(seriesKey) && // "William Warwick Book 6" placeholders
      !known.some((t) => sameBookTitle(p.title, t)) &&
      !p.foreign_only &&
      !mayBeForeign(p.title),
  )
  let changed = false
  for (const r of missing) {
    const before = rows.filter((o) => o.position < r.position && yearAt(o)).at(-1)
    const after = rows.find((o) => o.position > r.position && yearAt(o))
    if (!before) continue
    const lo = yearAt(before)!
    const hi = after ? yearAt(after)! : lo + 2
    // Strictly between the neighbours (or up to two years after the last one found), and only
    // when that leaves exactly one book: long series put out several books a year, and a guess
    // there would be wrong more often than right.
    const fits = candidates.filter(
      (c) => !used.has(c.ol_work_key) && c.first_published! > lo && c.first_published! < hi + (after ? 0 : 1),
    )
    if (fits.length !== 1) continue
    const pick = fits[0]
    const [saved] = (await upsertBooks(db, [pick], 0)) as { id: string }[]
    if (!saved?.id) continue
    used.add(pick.ol_work_key)
    r.book_id = saved.id
    r.title = pick.title
    year.set(saved.id, pick.first_published)
    changed = true
  }
  return changed
}

/**
 * Volumes published after the last one listed: Gemini's knowledge stops at its training date
 * (The Secret of Secrets, Robert Langdon 6, came out in 2025). Appends them in year order.
 */
async function appendNewer(
  db: Db,
  series: string,
  author: string | null | undefined,
  rows: Volume[],
  byPerson: (authors: string[]) => boolean,
): Promise<boolean> {
  const last = [...rows].reverse().find((r) => r.book_id)
  if (!author || !last) return false
  const { data } = await db.from('books').select('first_published').eq('id', last.book_id!).maybeSingle()
  let works: CatalogBook[]
  try {
    works = await newSeriesWorks(author, series)
  } catch (e) {
    console.warn('newer volumes lookup failed', e)
    return false
  }
  const lastYear =
    data?.first_published ?? works.find((w) => sameBookTitle(w.title, last.title))?.first_published ?? null
  if (!lastYear) return false
  const newer = works
    .filter(
      (w) =>
        w.first_published &&
        w.first_published > lastYear &&
        byPerson(w.authors) &&
        !isJunk(w.title, w.authors) &&
        !keyOf(w.title).includes(keyOf(series)) &&
        !rows.some((r) => sameBookTitle(r.title, w.title)),
    )
    .sort((a, b) => a.first_published! - b.first_published!)
  // One record per title (several editions of a new book can each be a work).
  const unique = newer.filter((w, i) => newer.findIndex((o) => sameBookTitle(o.title, w.title)) === i)
  let position = Math.max(...rows.map((r) => r.position))
  for (const w of unique.slice(0, 5)) {
    const [saved] = (await upsertBooks(db, [w], 0)) as { id: string }[]
    if (saved?.id) rows.push({ position: ++position, title: w.title, book_id: saved.id })
  }
  return unique.length > 0
}

type SeriesRow = {
  id: string
  name: string
  primary_author_id: string | null
  planned_volumes: number | null
}

/**
 * A verified series from our own tables, in reading order, or null. Only used when our
 * catalogue has nearly all its numbered volumes; otherwise the Gemini + Open Library lookup
 * below can still find and add the missing ones.
 */
async function verifiedSeries(db: Db, name: string) {
  const { data } = await db
    .rpc('find_series', { p_name: name })
    .maybeSingle<SeriesRow & { verified: boolean; source: string }>()
  // Verified (Wikidata, or Open Library confirmed by another source), or Open Library's own
  // list, which comes from the series numbers printed on the editions.
  if (!data || !(data.verified || data.source === 'openlibrary')) return null
  const { data: vols } = await db
    .from('book_series')
    .select('position, position_label, book_id')
    .eq('series_id', data.id)
    .eq('is_main', true)
    .order('position', { ascending: true, nullsFirst: false })
  if (!vols?.length || vols.length < 2) return null
  if (data.planned_volumes && vols.length < Math.ceil(data.planned_volumes * 0.9)) return null
  const { data: books } = await db
    .from('books')
    .select(BOOK_COLUMNS)
    .in(
      'id',
      vols.map((v) => v.book_id),
    )
  const byId = new Map((books ?? []).map((b) => [b.id, b]))
  let author: string | null = null
  if (data.primary_author_id) {
    const { data: a } = await db.from('authors').select('name').eq('id', data.primary_author_id).maybeSingle()
    author = a?.name ?? null
  }
  return {
    series: data.name,
    author,
    books: vols.map((v, i) => {
      const book = byId.get(v.book_id) ?? null
      return { position: v.position === null ? i + 1 : Number(v.position), title: book?.title ?? '', book }
    }),
  }
}

/** Keep a Gemini-built list in `series` too, unverified (lookups prefer a verified series). */
async function saveUnverified(db: Db, name: string, author: string | null, rows: Volume[]) {
  try {
    const slug = `${keyOf(name).replace(/ /g, '-')}-gemini`
    const { data: s, error } = await db
      .from('series')
      .upsert(
        { name, slug, source: 'gemini', verified: false, updated_at: new Date().toISOString() },
        { onConflict: 'slug' },
      )
      .select('id')
      .single()
    if (error || !s) return
    const vols = rows.filter((r): r is Volume & { book_id: string } => Boolean(r.book_id))
    const unique = vols.filter((v, i) => vols.findIndex((o) => o.book_id === v.book_id) === i)
    await db.from('book_series').delete().eq('series_id', s.id)
    if (unique.length)
      await db.from('book_series').insert(
        unique.map((v) => ({
          series_id: s.id,
          book_id: v.book_id,
          position: v.position,
          source: 'gemini',
        })),
      )
    if (author) {
      const { data: a } = await db
        .rpc('match_authors', { p_query: author })
        .limit(1)
        .maybeSingle<{ id: string }>()
      if (a) await db.from('series').update({ primary_author_id: a.id }).eq('id', s.id)
    }
  } catch (e) {
    console.warn('saving unverified series failed', e)
  }
}

const surnameMatch = (names: (string | null | undefined)[]) => {
  const surnames = names
    .filter((n): n is string => Boolean(n))
    .map((n) => n.toLowerCase().split(/\s+/).pop()!)
  return (authors: string[]) => authors.some((a) => surnames.some((s) => a.toLowerCase().includes(s)))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { data: auth } = await userClient(req).auth.getUser()
  if (!auth.user) return json({ error: 'Your session ended. Sign in again to keep reading.' }, 401)
  const body = await req.json().catch(() => ({}))
  const name = String(body.name ?? '')
    .trim()
    .slice(0, 100)
  if (name.length < 2) return json({ error: 'Type a series name, like Harry Potter.' }, 400)
  const db = serviceClient()
  const started = Date.now()

  try {
    const verified = await verifiedSeries(db, name)
    if (verified) return json(verified)

    const key = keyOf(name)
    let { data: cached } = await db.from('series_cache').select('*').eq('key', key).maybeSingle()

    if (!cached) {
      if (!geminiConfigured())
        return json({ error: 'Series lookup is not set up yet (missing Gemini key).' }, 503)
      const listed = await geminiJson<Listed>([{ text: prompt(name) }], SCHEMA, 40_000)
      if (!listed.found || !listed.books?.length) {
        await logMiss(db, 'series', name, null, 'not_found')
        return json({ series: null, books: [] })
      }

      // A second name for the same series (e.g. "hp" vs "harry potter") reuses the first lookup.
      const canonical = keyOf(listed.series)
      const { data: same } = await db.from('series_cache').select('*').eq('key', canonical).maybeSingle()
      if (same) {
        cached = same
        await db.from('series_cache').upsert({ ...same, key, created_at: undefined })
      } else {
        const books = listed.books
          .filter((b) => b.title?.trim())
          .sort((a, b) => a.position - b.position)
          .slice(0, MAX_BOOKS)
        // One broad search for the series name pulls in most volumes at once, including editions
        // titled "Series #3: Title" and pen-name credits (Geronimo Stilton is by Elisabetta Dami).
        const norm = (t: string) =>
          t
            .toLowerCase()
            .replace(/^(the|a|an)\s+/, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
        let pool: CatalogBook[] = []
        try {
          pool = await searchPool(listed.series, 100)
        } catch (e) {
          console.warn('series pool search failed', e)
        }
        const fromPool = (title: string, anyAuthor = false) => {
          const want = norm(title)
          if (want.length < 3) return undefined
          return pool
            .filter((p) => (anyAuthor || byPerson(p.authors)) && !p.foreign_only)
            .filter((p) => {
              const have = norm(p.title)
              return (
                have === want ||
                have.endsWith(` ${want}`) ||
                have.includes(`${want} `) ||
                have.includes(` ${want} `)
              )
            })
            .sort((a, b) => b.popularity - a.popularity)[0]
        }
        const seriesAuthors = new Set<string>(
          [listed.author, listed.catalog_author]
            .filter((a): a is string => Boolean(a))
            .map((a) => a.toLowerCase()),
        )
        const byPerson = (authors: string[]) =>
          authors.some((a) =>
            [...seriesAuthors].some((s) => a.toLowerCase().includes(s.split(/\s+/).pop() ?? s)),
          )

        const match = async (b: { position: number; title: string }) => {
          const pooled = fromPool(b.title)
          let id: string | null = null
          // upsertBooks drops junk records, so it can return nothing.
          if (pooled) id = ((await upsertBooks(db, [pooled], 0)) as { id: string }[])[0]?.id ?? null
          // Edge Functions stop at 150 s: past a minute, leave the rest for the next visit (which
          // retries missing volumes six at a time) rather than lose the whole lookup.
          if (!id && Date.now() - started < 60_000)
            id = await findVolume(db, b.title, byPerson, listed.catalog_author || listed.author)
          return { position: b.position, title: b.title, book_id: id }
        }
        // An author credited on several title matches is a series author too (catalogues often
        // credit the real writer, not the pen name on the cover).
        const credits = new Map<string, number>()
        for (const b of books) {
          const a = fromPool(b.title, true)?.authors[0]?.toLowerCase()
          if (a) credits.set(a, (credits.get(a) ?? 0) + 1)
        }
        for (const [a, n] of credits) if (n >= 3) seriesAuthors.add(a)
        const rows = []
        for (let i = 0; i < books.length; i += 4)
          rows.push(...(await Promise.all(books.slice(i, i + 4).map(match))))
        await fillGaps(db, listed.series, rows, byPerson, pool)
        await appendNewer(db, listed.series, listed.catalog_author || listed.author, rows, byPerson)
        const record = {
          name: listed.series,
          author: listed.author ?? null,
          books: rows,
          newer_checked_at: new Date().toISOString(),
        }
        // Only cache a decent match; a bad run (Open Library down) should be retried next time.
        // Never replace an earlier lookup that matched more volumes (Gemini's lists vary).
        const matched = rows.filter((r) => r.book_id).length
        const { data: prior } = await db
          .from('series_cache')
          .select('books')
          .eq('key', canonical)
          .maybeSingle()
        const priorMatched = ((prior?.books ?? []) as Volume[]).filter((b) => b.book_id).length
        if (matched >= Math.max(1, Math.min(10, rows.length / 3)) && matched >= priorMatched)
          await db
            .from('series_cache')
            .upsert([{ key: canonical, ...record }, ...(canonical === key ? [] : [{ key, ...record }])])
        await saveUnverified(db, listed.series, listed.author ?? null, rows)
        // Volumes we could not find in any catalogue: keep their titles to retry.
        for (const r of rows.filter((r) => !r.book_id).slice(0, 15))
          await logMiss(db, 'book', r.title, listed.author ?? null, 'series_volume')
        cached = { key, ...record }
      }
    }

    // Volumes we couldn't match last time get another try (better matching, a new catalogue).
    const cachedBooks = cached.books as Volume[]
    const missing = cachedBooks.filter((b) => !b.book_id).slice(0, 6)
    if (missing.length) {
      const byPerson = surnameMatch([cached.author])
      let changed = false
      for (const b of missing) {
        b.book_id = await findVolume(db, b.title, byPerson, cached.author ?? undefined)
        changed ||= Boolean(b.book_id)
      }
      if (await fillGaps(db, cached.name, cachedBooks, byPerson)) changed = true
      if (changed) await db.from('series_cache').update({ books: cachedBooks }).eq('name', cached.name)
    }
    // Once a month, look for volumes published since the list was made.
    const checked = cached.newer_checked_at ? Date.parse(cached.newer_checked_at) : 0
    if (Date.now() - checked > 30 * 86_400_000) {
      const added = await appendNewer(
        db,
        cached.name,
        cached.author,
        cachedBooks,
        surnameMatch([cached.author]),
      )
      await db
        .from('series_cache')
        .update({ newer_checked_at: new Date().toISOString(), ...(added ? { books: cachedBooks } : {}) })
        .eq('name', cached.name)
    }

    const ids = (cached.books as { book_id: string | null }[]).map((b) => b.book_id).filter(Boolean)
    const { data: books } = ids.length
      ? await db.from('books').select(BOOK_COLUMNS).in('id', ids)
      : { data: [] }
    const byId = new Map((books ?? []).map((b) => [b.id, b]))
    return json({
      series: cached.name,
      author: cached.author,
      books: (cached.books as { position: number; title: string; book_id: string | null }[]).map((b) => ({
        position: b.position,
        title: b.title,
        book: b.book_id ? (byId.get(b.book_id) ?? null) : null,
      })),
    })
  } catch (err) {
    console.error(err)
    return json(
      {
        error:
          'Our librarian came back empty-handed from the stacks. Give that series another try in a minute.',
      },
      500,
    )
  }
})
