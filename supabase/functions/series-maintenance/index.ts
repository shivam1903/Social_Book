// Scheduled upkeep of series and catalogue gaps (pg_cron calls it; see migration
// 20261208100700_series_maintenance). POST { job: 'gaps' | 'misses' | 'new-releases' }.
//   gaps          shelved books with no series: Wikidata, then the series printed on the editions.
//   misses        searches, series and imported titles we had no match for: Open Library, Google
//                 Books, Wikidata, then Gemini for a corrected spelling. Marks them resolved.
//   new-releases  series our readers have, checked once a month for volumes published since.
//   hardcover     compares series of shelved books, series people asked for and shelved books
//                 with no series against Hardcover's lists (each once a month).
// Hardcover is also the first source in gaps, misses and new-releases when HARDCOVER_TOKEN is set.
// No key is needed: each job runs at most once per period (maintenance_runs), so extra calls do
// nothing. Books are only added while the database is under CAP_MB; past it, what is missing is
// written down (series_checked.result, catalog_misses.note) instead.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient } from '../_shared/db.ts'
import { isJunk } from '../_shared/dedupe.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import {
  type CatalogBook,
  editionSeries,
  googleBooksSearch,
  isAuthorMatch,
  newSeriesWorks,
  searchByTitleAuthor,
  searchOpenLibrary,
} from '../_shared/openlibrary.ts'
import { sameBookTitle } from '../_shared/ranking.ts'
import { isEditionLine, parseSeries, seriesKey } from '../_shared/series-name.ts'
import {
  hardcoverToken,
  type HcSeries,
  searchSeries,
  seriesOfBook,
  seriesVolumes,
} from '../_shared/hardcover.ts'
import {
  NOT_STORY_SERIES,
  seriesByName,
  seriesInfo,
  seriesOfWorks,
  type WikiSeries,
} from '../_shared/wikidata.ts'

type Db = SupabaseClient
type Job = 'gaps' | 'misses' | 'new-releases' | 'hardcover'

const CAP_MB = 420
const PERIOD_HOURS: Record<Job, number> = { gaps: 20, misses: 6 * 24, 'new-releases': 20, hardcover: 1 }
// Light runs: the free-tier database has little CPU and disk headroom (see the 2026-12-08 outage).
const TIME_BUDGET_MS = 60_000 // Edge Functions stop at 150 s; each statement also stops at 8 s
const MAX_IMPORTS = 15
const MAX_HC_SERIES = 20 // series compared with Hardcover per sweep
const RUN_LEASE_MS = 150_000 // how long a run counts as "still running" if it never clears its mark

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

/** One run's budget: time, the number of books added, and the database size cap. */
class Budget {
  started = Date.now()
  imported = 0
  overCap = false
  private sinceCheck = Infinity
  constructor(private db: Db) {}
  timeLeft() {
    return Date.now() - this.started < TIME_BUDGET_MS
  }
  /** May one more book be added? Re-reads the database size every 10 books. */
  async room(): Promise<boolean> {
    if (this.imported >= MAX_IMPORTS || this.overCap) return false
    if (this.sinceCheck >= 10) {
      const { data } = await this.db.rpc('database_size_mb')
      this.overCap = Number(data) >= CAP_MB
      this.sinceCheck = 0
    }
    return !this.overCap
  }
  added(n = 1) {
    this.imported += n
    this.sinceCheck += n
  }
}

async function canonicalIds(db: Db, workKeys: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!workKeys.length) return out
  const { data } = await db.from('books').select('id, ol_work_key, dup_of, junk').in('ol_work_key', workKeys)
  for (const b of data ?? []) if (!b.junk) out.set(b.ol_work_key, b.dup_of ?? b.id)
  return out
}

/** Add one book found by title (and author), English editions only. Null if none or no room. */
async function importByTitle(
  db: Db,
  budget: Budget,
  title: string,
  author?: string | null,
): Promise<{ id: string | null; found: CatalogBook | null }> {
  let hits: CatalogBook[] = []
  try {
    hits = await searchByTitleAuthor(title, author ?? undefined, 5)
  } catch (e) {
    console.warn('open library search failed', title, e)
  }
  const pick = hits.find(
    (h) => sameBookTitle(h.title, title) && !h.foreign_only && !isJunk(h.title, h.authors),
  )
  if (!pick) return { id: null, found: null }
  if (!(await budget.room())) return { id: null, found: pick }
  const [saved] = (await upsertBooks(db, [pick], 0)) as { id: string }[]
  if (saved?.id) budget.added()
  return { id: saved?.id ?? null, found: pick }
}

/** Store a Wikidata series with every volume we have or can add. */
async function storeWikiSeries(db: Db, budget: Budget, s: WikiSeries) {
  if (s.types.some((t) => NOT_STORY_SERIES.has(t))) return null
  let { data: row } = await db.from('series').select('id').eq('wikidata_qid', s.qid).maybeSingle()
  const wholes = new Set(
    s.volumes.map((v) => v.ord?.trim()).filter((o): o is string => Boolean(o && /^[1-9]\d{0,3}$/.test(o))),
  )
  const fields = {
    name: s.name.slice(0, 200),
    alt_names: s.alt.slice(0, 10),
    source: 'wikidata',
    verified: true,
    planned_volumes: wholes.size || null,
    updated_at: new Date().toISOString(),
  }
  if (!row) {
    const base = slugify(s.name) || s.qid.toLowerCase()
    const { data: clash } = await db.from('series').select('id').eq('slug', base).maybeSingle()
    const { data: made, error } = await db
      .from('series')
      .insert({ ...fields, wikidata_qid: s.qid, slug: clash ? `${base}-${s.qid.toLowerCase()}` : base })
      .select('id')
      .single()
    if (error) throw error
    row = made
  } else {
    await db.from('series').update(fields).eq('id', row.id)
  }
  const seriesId = row!.id as string
  if (s.authorOl.length) {
    const { data: a } = await db
      .from('authors')
      .select('id')
      .in(
        'ol_author_key',
        s.authorOl.map((k) => `/authors/${k}`),
      )
      .limit(1)
      .maybeSingle()
    if (a) await db.from('series').update({ primary_author_id: a.id }).eq('id', seriesId)
  }

  const have = await canonicalIds(
    db,
    s.volumes.filter((v) => v.ol).map((v) => `/works/${v.ol}`),
  )
  const links = new Map<
    string,
    { position: number | null; position_label: string | null; is_main: boolean }
  >()
  const missing: string[] = []
  for (const v of s.volumes.sort((a, b) => Number(a.ord ?? 999) - Number(b.ord ?? 999))) {
    let id = v.ol ? (have.get(`/works/${v.ol}`) ?? null) : null
    if (!id && v.title && budget.timeLeft()) {
      const got = await importByTitle(db, budget, v.title, s.authorName)
      id = got.id
      if (!id && got.found) missing.push(`${v.ord ? `${v.ord}. ` : ''}${v.title}`)
    }
    if (!id) continue
    const n = v.ord !== null && /^\d{1,4}(\.\d{1,2})?$/.test(v.ord.trim()) ? Number(v.ord) : null
    const prior = links.get(id)
    if (!prior || (prior.position === null && n !== null))
      links.set(id, {
        position: n,
        position_label: v.ord !== null && n === null ? v.ord.slice(0, 40) : null,
        is_main: n !== null,
      })
  }
  if (links.size)
    await db.from('book_series').upsert(
      [...links].map(([book_id, l]) => ({ series_id: seriesId, book_id, source: 'wikidata', ...l })),
      { onConflict: 'series_id,book_id' },
    )
  return { seriesId, linked: links.size, missing }
}

/** Is this the same writer? Surname match either way round. */
const sameWriter = (a: string | null | undefined, b: string | null | undefined) => {
  if (!a || !b) return false
  const last = (n: string) =>
    n
      .toLowerCase()
      .replace(/[^a-z\s]/g, '')
      .trim()
      .split(/\s+/)
      .pop() ?? ''
  return last(a) === last(b)
}

type OurSeries = {
  id: string
  name: string
  source: string
  verified: boolean
  planned_volumes: number | null
  hardcover_id: number | null
}

/** Our series for a Hardcover one: the same Hardcover id, or the same name by the same writer. */
async function ourSeriesFor(db: Db, hc: HcSeries, author: string | null): Promise<OurSeries | null> {
  const cols = 'id, name, source, verified, planned_volumes, hardcover_id'
  const { data: byId } = await db.from('series').select(cols).eq('hardcover_id', hc.id).maybeSingle()
  if (byId) return byId as OurSeries
  // "Alex Rider (Books)" is our "Alex Rider".
  const plain = hc.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  const { data: named } = await db.rpc('find_series', { p_name: plain }).select(cols).maybeSingle<OurSeries>()
  if (!named) return null
  const { data: linked } = await db
    .from('book_series')
    .select('book:books(authors)')
    .eq('series_id', named.id)
    .limit(5)
  const authors = ((linked ?? []) as unknown as { book: { authors: string[] } | null }[]).flatMap(
    (l) => l.book?.authors ?? [],
  )
  return !authors.length || authors.some((a) => sameWriter(a, author)) ? named : null
}

/**
 * Store a Hardcover series: match each volume to our books (ISBN, then title by the same writer),
 * add the missing ones under the size cap (Open Library record first, else a plain record with no
 * cover), and link them in place. A Gemini list for the same series is replaced. The series is
 * verified when Hardcover agrees with a list we already had, or when every numbered volume was
 * already in our catalogue in publication order.
 */
async function storeHardcoverSeries(db: Db, budget: Budget, hc: HcSeries) {
  const author = hc.author ?? hc.volumes[0]?.authors[0] ?? null
  const vols = hc.volumes.filter((v) => !v.authors.length || v.authors.some((a) => sameWriter(a, author)))
  const whole = vols.filter((v) => v.main)
  if (!whole.length || isEditionLine(hc.name)) return null
  const ours = await ourSeriesFor(db, hc, author)
  const plainName = hc.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim()

  // Our books by this writer, and by ISBN.
  const { data: mine } = author
    ? await db.rpc('books_by_author', { p_name: author, p_limit: 500 })
    : { data: [] }
  const byWriter = (mine ?? []) as { id: string; title: string }[]
  const isbns = vols.map((v) => v.isbn13).filter((i): i is string => Boolean(i))
  const { data: isbnRows } = isbns.length
    ? await db.from('books').select('id, dup_of, isbn13').in('isbn13', isbns)
    : { data: [] }
  const byIsbn = new Map(
    ((isbnRows ?? []) as { id: string; dup_of: string | null; isbn13: string }[]).map((b) => [
      b.isbn13,
      b.dup_of ?? b.id,
    ]),
  )

  // What this series already lists (titles too: catalogues spell the writer differently,
  // "J.K. Rowling" and "J. K. Rowling", so books_by_author can miss a book we have).
  const { data: prior } = ours
    ? await db.from('book_series').select('book_id, position, book:books(title)').eq('series_id', ours.id)
    : { data: [] }
  const priorRows = (prior ?? []) as unknown as {
    book_id: string
    position: number | null
    book: { title: string } | null
  }[]

  const matched: { v: (typeof vols)[number]; id: string; had: boolean }[] = []
  const missing: string[] = []
  for (const v of vols) {
    let id =
      (v.isbn13 && byIsbn.get(v.isbn13)) ||
      priorRows.find((p) => p.book && sameBookTitle(p.book.title, v.title))?.book_id ||
      byWriter.find((b) => sameBookTitle(b.title, v.title))?.id ||
      null
    const had = Boolean(id)
    if (!id && budget.timeLeft()) {
      const got = await importByTitle(db, budget, v.title, author)
      id = got.id
      if (!id && !got.found && (await budget.room())) {
        // Not in Open Library either: a plain record from Hardcover's facts (no cover image).
        const [saved] = (await upsertBooks(
          db,
          [
            {
              ol_work_key: `hc:${v.bookId}`,
              title: v.title,
              authors: v.authors.length ? v.authors : author ? [author] : [],
              subjects: [],
              cover_url: null,
              isbn13: v.isbn13,
              page_count: null,
              first_published: v.year,
              popularity: 0,
            },
          ],
          0,
        )) as { id: string }[]
        if (saved?.id) {
          budget.added()
          id = saved.id
        }
      }
      if (!id) missing.push(`${v.position}. ${v.title}`)
    }
    if (id && !matched.some((m) => m.id === id)) matched.push({ v, id, had })
  }
  if (!matched.length) return { seriesId: ours?.id ?? null, linked: 0, missing, verified: false }

  // Agreement with what we had before.
  const priorPos = new Map(priorRows.map((p) => [p.book_id, p.position]))
  const wholeMatched = matched.filter((m) => m.v.main)
  const agree = wholeMatched.filter(
    (m) => priorPos.has(m.id) && (priorPos.get(m.id) === null || Number(priorPos.get(m.id)) === m.v.position),
  ).length
  const agreesWithPrior = priorPos.size >= 2 && agree >= 0.8 * Math.min(priorPos.size, whole.length)
  const years = whole.map((v) => v.year ?? 0)
  const inOrder = years.every((y, i) => i === 0 || !y || !years[i - 1] || y >= years[i - 1])
  const allHad = whole.length >= 2 && wholeMatched.length === whole.length && wholeMatched.every((m) => m.had)
  // Hardcover's own list can be short (one record for a four-book series): it only verifies on
  // its own when it is at least as long as what we had.
  const verified = agreesWithPrior || (allHad && inOrder && whole.length >= priorPos.size)

  const planned = new Set(whole.map((v) => v.position)).size
  let seriesId: string
  if (!ours) {
    const base = `${slugify(plainName)}-hc`
    const { data: made, error } = await db
      .from('series')
      .upsert(
        {
          name: plainName,
          slug: base,
          source: 'hardcover',
          hardcover_id: hc.id,
          verified,
          planned_volumes: planned,
          status: hc.completed ? 'complete' : 'unknown',
          updated_at: new Date().toISOString(),
          hardcover_checked_at: new Date().toISOString(),
        },
        { onConflict: 'slug' },
      )
      .select('id')
      .single()
    if (error) throw error
    seriesId = made.id
  } else {
    seriesId = ours.id
    // A Gemini list is replaced only by a Hardcover list at least as full.
    const { count: had } = await db
      .from('book_series')
      .select('book_id', { count: 'exact', head: true })
      .eq('series_id', ours.id)
    const replace = ours.source === 'gemini' && matched.length >= (had ?? 0)
    await db
      .from('series')
      .update({
        ...(ours.hardcover_id ? {} : { hardcover_id: hc.id }),
        ...(replace ? { source: 'hardcover', name: plainName } : {}),
        ...(verified && !ours.verified ? { verified: true } : {}),
        ...(replace || !ours.planned_volumes || planned > ours.planned_volumes
          ? { planned_volumes: planned }
          : {}),
        ...(hc.completed ? { status: 'complete' } : {}),
        hardcover_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', seriesId)
    if (replace) await db.from('book_series').delete().eq('series_id', seriesId)
  }
  if (author) {
    const { data: a } = await db
      .rpc('match_authors', { p_query: author })
      .limit(1)
      .maybeSingle<{ id: string }>()
    if (a) {
      await db
        .from('series')
        .update({ primary_author_id: a.id })
        .eq('id', seriesId)
        .is('primary_author_id', null)
      if (hc.authorId)
        await db.from('authors').update({ hardcover_id: hc.authorId }).eq('id', a.id).is('hardcover_id', null)
    }
  }
  // Links: new ones in Hardcover's places; places we already had are kept.
  await db.from('book_series').upsert(
    matched.map((m) => ({
      series_id: seriesId,
      book_id: m.id,
      position: m.v.position,
      is_main: m.v.main,
      source: 'hardcover',
    })),
    { onConflict: 'series_id,book_id', ignoreDuplicates: true },
  )
  for (const m of matched)
    await db.from('books').update({ hardcover_id: m.v.bookId }).eq('id', m.id).is('hardcover_id', null)
  // A verified Wikidata list of the same name decides what is a main volume.
  await db.rpc('tidy_series', { p_series: seriesId })
  return { seriesId, linked: matched.length, missing, verified }
}

/** Find a series on Hardcover by our name for it (and writer, when we know one). */
async function hardcoverByName(name: string, author: string | null): Promise<HcSeries | null> {
  if (!hardcoverToken()) return null
  const hits = await searchSeries(name).catch((e) => {
    console.warn('hardcover search failed', name, e)
    return []
  })
  // Hardcover often has several records for one series ("Alex Rider", "Alex Rider (Books)",
  // "Alex Rider (Graphic Novels)"): take the fullest by the same writer, never a comics edition.
  const key = seriesKey(name)
  const base = (n: string) => seriesKey(n.replace(/\([^)]*\)/g, ' '))
  const ok = hits.filter(
    (h) =>
      !/graphic|manga|comic|audio|box|collection/i.test(h.name) && (!author || sameWriter(h.author, author)),
  )
  const byFullest = (a: { primary: number }, b: { primary: number }) => b.primary - a.primary
  const hit =
    ok.filter((h) => base(h.name) === key && h.primary >= 1).sort(byFullest)[0] ??
    (author ? ok.filter((h) => h.primary >= 2).sort(byFullest)[0] : undefined)
  return hit ? await seriesVolumes(hit.id).catch(() => null) : null
}

/** Compare one of our series with Hardcover's list and fill it in. */
async function refreshFromHardcover(
  db: Db,
  budget: Budget,
  s: { id: string; name: string; hardcover_id: number | null },
) {
  const { data: linked } = await db
    .from('book_series')
    .select('book:books(authors)')
    .eq('series_id', s.id)
    .limit(3)
  const author =
    ((linked ?? []) as unknown as { book: { authors: string[] } | null }[])[0]?.book?.authors[0] ?? null
  const hc = s.hardcover_id
    ? await seriesVolumes(s.hardcover_id).catch(() => null)
    : await hardcoverByName(s.name, author)
  if (!hc) {
    await db.from('series').update({ hardcover_checked_at: new Date().toISOString() }).eq('id', s.id)
    return null
  }
  const r = await storeHardcoverSeries(db, budget, hc)
  // Ran out of time part-way: look again on the next run, not next month.
  if (!budget.timeLeft())
    await db
      .from('series')
      .update({ hardcover_checked_at: null })
      .in(
        'id',
        [s.id, r?.seriesId].filter((x): x is string => Boolean(x)),
      )
  return r
}

/**
 * The Hardcover sweep: series of shelved books (Gemini-only lists and gaps first), series people
 * looked for, and shelved books with no series. Each is looked at once a month.
 */
/** One series by name (our record of it), compared with Hardcover now. */
async function hardcoverOne(db: Db, budget: Budget, name: string) {
  const { data: s } = await db
    .rpc('find_series', { p_name: name })
    .select('id, name, hardcover_id')
    .maybeSingle<{ id: string; name: string; hardcover_id: number | null }>()
  if (!s) return { error: `no series named ${name}` }
  return { [s.name]: await refreshFromHardcover(db, budget, s) }
}

async function hardcoverSweep(db: Db, budget: Budget) {
  if (!hardcoverToken()) return { error: 'HARDCOVER_TOKEN is not set' }
  const month = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const report: Record<string, string> = {}
  const more = () => budget.timeLeft() && Object.keys(report).length < MAX_HC_SERIES
  const { data: cov } = await db
    .from('series_coverage')
    .select('readers, missing_positions, series!inner(id, name, source, hardcover_id, hardcover_checked_at)')
    .order('readers', { ascending: false })
  type Cov = {
    missing_positions: number[]
    series: {
      id: string
      name: string
      source: string
      hardcover_id: number | null
      hardcover_checked_at: string | null
    }
  }
  const due = ((cov ?? []) as unknown as Cov[])
    .filter((c) => !c.series.hardcover_checked_at || c.series.hardcover_checked_at < month)
    .sort(
      (a, b) =>
        Number(b.series.source === 'gemini') - Number(a.series.source === 'gemini') ||
        b.missing_positions.length - a.missing_positions.length,
    )
  for (const c of due) {
    if (!more()) break
    const r = await refreshFromHardcover(db, budget, c.series)
    report[c.series.name] = r
      ? `${r.linked} linked${r.verified ? ', verified' : ''}${r.missing.length ? `; missing: ${r.missing.join(' | ')}` : ''}`
      : 'not on Hardcover'
  }
  // Every list that only Gemini gave us (people looked these up, shelved or not).
  const { data: gem } = await db
    .from('series')
    .select('id, name, hardcover_id')
    .eq('source', 'gemini')
    .or(`hardcover_checked_at.is.null,hardcover_checked_at.lt.${month}`)
    .limit(20)
  for (const g of (gem ?? []) as { id: string; name: string; hardcover_id: number | null }[]) {
    if (!more()) break
    const r = await refreshFromHardcover(db, budget, g)
    report[g.name] = r
      ? `${r.linked} linked${r.verified ? ', verified' : ''}${r.missing.length ? `; missing: ${r.missing.join(' | ')}` : ''}`
      : 'not on Hardcover'
  }
  // Series people asked for that we still don't have.
  const { data: asked } = await db
    .from('catalog_misses')
    .select('id, query')
    .eq('kind', 'series')
    .is('resolved_at', null)
    .limit(20)
  for (const m of (asked ?? []) as { id: number; query: string }[]) {
    if (!more()) break
    const hc = await hardcoverByName(m.query, null)
    const r = hc ? await storeHardcoverSeries(db, budget, hc) : null
    if (r?.seriesId) {
      await db
        .from('catalog_misses')
        .update({ resolved_at: new Date().toISOString(), resolved_series_id: r.seriesId })
        .eq('id', m.id)
      report[`miss: ${m.query}`] = `${hc!.name}: ${r.linked} linked`
    }
  }
  // Shelved books with no series.
  const { data: books } = await db.rpc('series_gap_candidates', { p_limit: 40 })
  for (const b of (books ?? []) as { book_id: string; title: string; authors: string[] }[]) {
    if (!more()) break
    const r = await hardcoverForBook(db, budget, b.title, b.authors[0] ?? null)
    if (r) report[`book: ${b.title}`] = r
  }
  return { checked: Object.keys(report).length, report }
}

/** A book with no series: ask Hardcover which series it is in, and store that series. */
async function hardcoverForBook(db: Db, budget: Budget, title: string, author: string | null) {
  if (!hardcoverToken()) return null
  const ids = await seriesOfBook(title, author ?? undefined).catch(() => [] as number[])
  for (const id of ids.slice(0, 2)) {
    const hc = await seriesVolumes(id).catch(() => null)
    // The same book (Kalam's "Wings of Fire" is not the dragon series): same title and writer.
    if (
      !hc ||
      !hc.volumes.some((v) => sameBookTitle(v.title, title) && v.authors.some((a) => sameWriter(a, author)))
    )
      continue
    if (isEditionLine(hc.name)) continue
    const r = await storeHardcoverSeries(db, budget, hc)
    if (r?.linked) return `linked to ${hc.name} (Hardcover)`
  }
  return null
}

/** The series most English editions of a work print, with the book's place in it. */
async function seriesFromEditions(workKey: string): Promise<{ name: string; n: number } | null> {
  const votes = new Map<string, { name: string; n: Map<number, number>; count: number }>()
  for (const raw of await editionSeries(workKey)) {
    const p = parseSeries(raw)
    if (!p || isEditionLine(p.name)) continue
    const k = seriesKey(p.name)
    const v = votes.get(k) ?? { name: p.name, n: new Map(), count: 0 }
    v.count++
    v.n.set(p.n, (v.n.get(p.n) ?? 0) + 1)
    votes.set(k, v)
  }
  const best = [...votes.values()].sort((a, b) => b.count - a.count)[0]
  if (!best) return null
  const [n, c] = [...best.n].sort((a, b) => b[1] - a[1])[0]
  return c * 2 > best.count ? { name: best.name, n } : null // a clear majority on the place
}

async function gaps(db: Db, budget: Budget) {
  const { data: books, error } = await db.rpc('series_gap_candidates', { p_limit: 25 })
  if (error) throw error
  const list = (books ?? []) as { book_id: string; ol_work_key: string; title: string; authors: string[] }[]
  const olIds = list.map((b) => b.ol_work_key.match(/^\/works\/(OL\d+W)$/)?.[1]).filter(Boolean) as string[]
  let wiki = new Map<string, string[]>()
  try {
    wiki = await seriesOfWorks(olIds)
  } catch (e) {
    console.warn('wikidata lookup failed', e)
  }
  const done = new Set<string>()
  const results: Record<string, string> = {}
  for (const b of list) {
    if (!budget.timeLeft()) break
    let result = 'none'
    const qids = wiki.get(b.ol_work_key.replace('/works/', '')) ?? []
    for (const q of qids) {
      if (done.has(q)) {
        result = 'linked'
        continue
      }
      done.add(q)
      const info = await seriesInfo(q).catch(() => null)
      const stored = info ? await storeWikiSeries(db, budget, info) : null
      if (stored) {
        result = stored.missing.length
          ? `linked; missing (size cap): ${stored.missing.slice(0, 20).join(' | ')}`
          : 'linked'
      }
    }
    if (result === 'none') {
      const r = await hardcoverForBook(db, budget, b.title, b.authors[0] ?? null)
      if (r) result = 'linked'
    }
    if (result === 'none' && b.ol_work_key.startsWith('/works/')) {
      const ed = await seriesFromEditions(b.ol_work_key)
      if (ed) {
        result = await linkToNamedSeries(db, budget, b.book_id, b.authors[0] ?? null, ed.name, ed.n)
      }
    }
    // Still not linked to anything: write down that we looked.
    const { count } = await db
      .from('book_series')
      .select('book_id', { count: 'exact', head: true })
      .eq('book_id', b.book_id)
    if (!count && result.startsWith('linked')) result = 'none'
    results[b.title] = result
    await db
      .from('series_checked')
      .upsert({ book_id: b.book_id, checked_at: new Date().toISOString(), result })
  }

  // Series our readers have with numbered places still missing: read Wikidata's list again and
  // add the volumes we can (most-read series first).
  const { data: open } = await db
    .from('series_coverage')
    .select('series_id, name, missing_positions, series!inner(wikidata_qid)')
    .neq('missing_positions', '{}')
    .not('series.wikidata_qid', 'is', null)
    .order('readers', { ascending: false })
    .limit(5)
  const filled: Record<string, string[]> = {}
  // Hardcover first: incomplete series and Gemini-only lists of shelved books.
  const { data: weak } = await db
    .from('series_coverage')
    .select('name, missing_positions, source, series!inner(id, name, hardcover_id)')
    .order('readers', { ascending: false })
    .limit(60)
  type Weak = {
    name: string
    source: string
    missing_positions: number[]
    series: { id: string; name: string; hardcover_id: number | null }
  }
  const weakest = ((weak ?? []) as unknown as Weak[])
    .filter((c) => c.source === 'gemini' || c.missing_positions.length)
    .slice(0, 5)
  for (const c of weakest) {
    if (!budget.timeLeft() || !hardcoverToken()) break
    const r = await refreshFromHardcover(db, budget, c.series)
    if (r) filled[c.name] = [`Hardcover: ${r.linked} linked`, ...r.missing.map((m) => `missing: ${m}`)]
  }
  for (const c of (open ?? []) as unknown as { name: string; series: { wikidata_qid: string } }[]) {
    if (!budget.timeLeft()) break
    const info = await seriesInfo(c.series.wikidata_qid).catch(() => null)
    const stored = info ? await storeWikiSeries(db, budget, info) : null
    if (stored)
      filled[c.name] = stored.missing.length ? [`missing (size cap): ${stored.missing.join(' | ')}`] : []
  }
  return { checked: Object.keys(results).length, results, refilled: filled }
}

/** A book whose editions say "Name #n": join our series of that name, or Wikidata's, or a new one. */
async function linkToNamedSeries(
  db: Db,
  budget: Budget,
  bookId: string,
  author: string | null,
  name: string,
  n: number,
): Promise<string> {
  const { data: ours } = await db.rpc('find_series', { p_name: name }).maybeSingle<{ id: string }>()
  let seriesId = ours?.id ?? null
  if (!seriesId) {
    const qids = await seriesByName(name).catch(() => [] as string[])
    for (const q of qids.slice(0, 2)) {
      const info = await seriesInfo(q).catch(() => null)
      if (!info) continue
      // Only a series by the same writer.
      if (author && info.authorName && !isAuthorMatch(info.authorName, [author])) continue
      const stored = await storeWikiSeries(db, budget, info)
      if (stored) {
        seriesId = stored.seriesId
        break
      }
    }
  }
  if (!seriesId) {
    const slug = `${seriesKey(name).replace(/ /g, '-')}-ol`
    const { data: made } = await db
      .from('series')
      .upsert(
        { name, slug, source: 'openlibrary', verified: false, updated_at: new Date().toISOString() },
        { onConflict: 'slug' },
      )
      .select('id')
      .single()
    seriesId = made?.id ?? null
  }
  if (!seriesId) return 'none'
  await db
    .from('book_series')
    .upsert(
      { series_id: seriesId, book_id: bookId, position: n, is_main: true, source: 'openlibrary' },
      { onConflict: 'series_id,book_id', ignoreDuplicates: true },
    )
  return 'linked'
}

type Miss = {
  id: number
  kind: 'book' | 'series' | 'import'
  query: string
  author: string | null
  attempts: number
}

const CORRECT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    kind: { type: 'STRING' },
    title: { type: 'STRING' },
    author: { type: 'STRING' },
  },
  required: ['found'],
}

/** Gemini's reading of a search we found nothing for: a misspelt title, series or author. */
async function correct(m: Miss): Promise<{ title: string; author?: string; kind?: string } | null> {
  if (!geminiConfigured()) return null
  const what = m.kind === 'series' ? 'book series' : 'book or author'
  const r = await geminiJson<{ found: boolean; kind?: string; title?: string; author?: string }>(
    [
      {
        text:
          `Someone searched a book catalogue for this ${what} and got no results: "${m.query}"` +
          (m.author ? ` (author: ${m.author})` : '') +
          '. If it is a real, published book, series or author (maybe misspelt), return found=true, kind ' +
          '("book", "series" or "author"), the correct English title or series name (empty for an author), ' +
          'and the author. Otherwise return found=false.',
      },
    ],
    CORRECT_SCHEMA,
    20_000,
  ).catch(() => null)
  if (!r?.found || !(r.title || r.author)) return null
  return { title: r.title || r.author!, author: r.author || undefined, kind: r.kind }
}

async function resolveBook(
  db: Db,
  budget: Budget,
  q: string,
  author: string | null,
): Promise<{ bookId: string | null; note: string | null }> {
  // Already in our catalogue (another lookup may have added it)?
  const { data: local } = await db.rpc('search_books', { p_query: q, p_limit: 5 })
  const near = ((local ?? []) as { id: string; title: string; authors: string[] }[]).find(
    (b) => sameBookTitle(b.title, q) || isAuthorMatch(q, b.authors),
  )
  if (near) return { bookId: near.id, note: null }

  let hits: CatalogBook[] = []
  try {
    hits = author ? await searchByTitleAuthor(q, author, 5) : await searchOpenLibrary(q, 12)
  } catch (e) {
    console.warn('open library search failed', q, e)
  }
  if (!hits.length) hits = await googleBooksSearch(q, author ?? undefined, 5).catch(() => [])
  hits = hits.filter((h) => !h.foreign_only && !isJunk(h.title, h.authors))
  const byTitle = hits.filter((h) => sameBookTitle(h.title, q))
  const byAuthor = hits.filter((h) => isAuthorMatch(q, h.authors))
  const take = byTitle.length ? byTitle.slice(0, 1) : byAuthor.length >= 2 ? byAuthor.slice(0, 8) : []
  if (!take.length) return { bookId: null, note: null }
  if (!(await budget.room())) return { bookId: null, note: `found, over size cap: ${take[0].title}` }
  const saved = (await upsertBooks(db, take, 0)) as { id: string }[]
  budget.added(saved.length)
  return { bookId: saved[0]?.id ?? null, note: null }
}

async function resolveSeries(db: Db, budget: Budget, name: string): Promise<string | null> {
  const { data: ours } = await db.rpc('find_series', { p_name: name }).maybeSingle<{ id: string }>()
  if (ours) return ours.id
  const hc = await hardcoverByName(name, null)
  const fromHc = hc ? await storeHardcoverSeries(db, budget, hc) : null
  if (fromHc?.seriesId) return fromHc.seriesId
  for (const q of (await seriesByName(name).catch(() => [] as string[])).slice(0, 1)) {
    const info = await seriesInfo(q).catch(() => null)
    const stored = info ? await storeWikiSeries(db, budget, info) : null
    if (stored) return stored.seriesId
  }
  return null
}

async function misses(db: Db, budget: Budget) {
  const { data, error } = await db
    .from('catalog_misses')
    .select('id, kind, query, author, attempts')
    .is('resolved_at', null)
    .lt('attempts', 6)
    .order('last_tried_at', { ascending: true, nullsFirst: true })
    .order('times_seen', { ascending: false })
    .limit(40)
  if (error) throw error
  let resolved = 0
  let tried = 0
  for (const m of (data ?? []) as Miss[]) {
    if (!budget.timeLeft()) break
    tried++
    let bookId: string | null = null
    let seriesId: string | null = null
    let note: string | null = null
    if (m.kind === 'series') seriesId = await resolveSeries(db, budget, m.query)
    else ({ bookId, note } = await resolveBook(db, budget, m.query, m.author))
    if (!bookId && !seriesId && !note) {
      const fixed = await correct(m)
      if (fixed && seriesKey(fixed.title) !== seriesKey(m.query)) {
        if (m.kind === 'series' || fixed.kind === 'series')
          seriesId = await resolveSeries(db, budget, fixed.title)
        if (!seriesId)
          ({ bookId, note } = await resolveBook(db, budget, fixed.title, fixed.author ?? m.author))
      }
    }
    const now = new Date().toISOString()
    await db
      .from('catalog_misses')
      .update({
        attempts: m.attempts + 1,
        last_tried_at: now,
        note,
        ...(bookId || seriesId
          ? { resolved_at: now, resolved_book_id: bookId, resolved_series_id: seriesId }
          : {}),
      })
      .eq('id', m.id)
    if (bookId || seriesId) resolved++
  }
  return { tried, resolved }
}

async function newReleases(db: Db, budget: Budget) {
  const { data, error } = await db.rpc('series_release_candidates', { p_limit: 30 })
  if (error) throw error
  const report: Record<string, string[]> = {}
  for (const s of (data ?? []) as { series_id: string; name: string; author: string | null }[]) {
    if (!budget.timeLeft()) break
    const added: string[] = []
    // Hardcover lists new volumes in their places; Open Library's newest works are the fallback.
    const { data: row } = await db
      .from('series')
      .select('id, name, hardcover_id')
      .eq('id', s.series_id)
      .single()
    const before = (
      await db
        .from('book_series')
        .select('book_id', { count: 'exact', head: true })
        .eq('series_id', s.series_id)
    ).count
    const fromHc = row && hardcoverToken() ? await refreshFromHardcover(db, budget, row) : null
    if (fromHc) {
      const after = (
        await db
          .from('book_series')
          .select('book_id', { count: 'exact', head: true })
          .eq('series_id', s.series_id)
      ).count
      if ((after ?? 0) > (before ?? 0)) added.push(`${(after ?? 0) - (before ?? 0)} from Hardcover`)
      added.push(...fromHc.missing.map((m) => `not added: ${m}`))
    }
    if (s.author && !fromHc) {
      const { data: vols } = await db
        .from('book_series')
        .select('position, book:books(title, first_published)')
        .eq('series_id', s.series_id)
      type Vol = { position: number | null; book: { title: string; first_published: number | null } | null }
      const rows = (vols ?? []) as unknown as Vol[]
      const lastYear = Math.max(0, ...rows.map((r) => r.book?.first_published ?? 0))
      let position = Math.max(0, ...rows.map((r) => Number(r.position ?? 0)))
      let works: CatalogBook[] = []
      try {
        works = await newSeriesWorks(s.author, s.name)
      } catch (e) {
        console.warn('new volumes lookup failed', s.name, e)
      }
      const newer = works
        .filter(
          (w) =>
            lastYear &&
            w.first_published &&
            w.first_published > lastYear &&
            isAuthorMatch(s.author!, w.authors) &&
            !isJunk(w.title, w.authors) &&
            !seriesKey(w.title).includes(seriesKey(s.name)) &&
            !rows.some((r) => r.book && sameBookTitle(r.book.title, w.title)),
        )
        .sort((a, b) => a.first_published! - b.first_published!)
      const unique = newer.filter((w, i) => newer.findIndex((o) => sameBookTitle(o.title, w.title)) === i)
      for (const w of unique.slice(0, 5)) {
        if (!(await budget.room())) {
          added.push(`not added (size cap): ${w.title}`)
          continue
        }
        const [saved] = (await upsertBooks(db, [w], 0)) as { id: string }[]
        if (!saved?.id) continue
        budget.added()
        await db.from('book_series').upsert(
          {
            series_id: s.series_id,
            book_id: saved.id,
            position: ++position,
            is_main: true,
            source: 'openlibrary',
          },
          { onConflict: 'series_id,book_id', ignoreDuplicates: true },
        )
        added.push(w.title)
      }
    }
    await db.from('series').update({ newer_checked_at: new Date().toISOString() }).eq('id', s.series_id)
    if (added.length) report[s.name] = added
  }
  return { checked: (data ?? []).length, added: report }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const body = await req.json().catch(() => ({}))
  const job = body.job as Job
  if (!(job in PERIOD_HOURS))
    return json({ error: 'job must be gaps, misses, new-releases or hardcover' }, 400)
  const db = serviceClient()

  // One series job at a time: skip while another one is still running.
  const { data: busy } = await db
    .from('maintenance_runs')
    .select('job')
    .neq('job', job)
    .gt('running_until', new Date().toISOString())
    .limit(1)
  if (busy?.length) return json({ skipped: `${busy[0].job} is still running` })

  // At most one run per period: claim the slot first, so overlapping calls do nothing.
  const cutoff = new Date(Date.now() - PERIOD_HOURS[job] * 3_600_000).toISOString()
  await db.from('maintenance_runs').upsert({ job }, { onConflict: 'job', ignoreDuplicates: true })
  const { data: claimed } = await db
    .from('maintenance_runs')
    .update({ last_run_at: new Date().toISOString() })
    .eq('job', job)
    .or(`last_run_at.is.null,last_run_at.lt.${cutoff}`)
    .select('job')
  if (!claimed?.length) return json({ skipped: 'ran recently' })
  await db
    .from('maintenance_runs')
    .update({ running_until: new Date(Date.now() + RUN_LEASE_MS).toISOString() })
    .eq('job', job)

  const budget = new Budget(db)
  try {
    const result =
      job === 'hardcover'
        ? typeof body.series === 'string' && body.series.trim()
          ? await hardcoverOne(db, budget, body.series.trim().slice(0, 100))
          : await hardcoverSweep(db, budget)
        : job === 'gaps'
          ? await gaps(db, budget)
          : job === 'misses'
            ? await misses(db, budget)
            : await newReleases(db, budget)
    const summary = {
      ...result,
      imported: budget.imported,
      over_cap: budget.overCap,
      ms: Date.now() - budget.started,
    }
    await db.from('maintenance_runs').update({ last_result: summary, running_until: null }).eq('job', job)
    return json(summary)
  } catch (err) {
    console.error(err)
    const message = err instanceof Error ? err.message : 'failed'
    await db
      .from('maintenance_runs')
      .update({ last_result: { error: message }, running_until: null })
      .eq('job', job)
    return json({ error: message }, 500)
  }
})
