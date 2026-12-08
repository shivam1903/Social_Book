// Scheduled upkeep of series and catalogue gaps (pg_cron calls it; see migration
// 20261208100700_series_maintenance). POST { job: 'gaps' | 'misses' | 'new-releases' }.
//   gaps          shelved books with no series: Wikidata, then the series printed on the editions.
//   misses        searches, series and imported titles we had no match for: Open Library, Google
//                 Books, Wikidata, then Gemini for a corrected spelling. Marks them resolved.
//   new-releases  series our readers have, checked once a month for volumes published since.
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
  NOT_STORY_SERIES,
  seriesByName,
  seriesInfo,
  seriesOfWorks,
  type WikiSeries,
} from '../_shared/wikidata.ts'

type Db = SupabaseClient
type Job = 'gaps' | 'misses' | 'new-releases'

const CAP_MB = 420
const PERIOD_HOURS: Record<Job, number> = { gaps: 20, misses: 6 * 24, 'new-releases': 20 }
const TIME_BUDGET_MS = 110_000 // Edge Functions stop at 150 s
const MAX_IMPORTS = 40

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
    if (s.author) {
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
        await db
          .from('book_series')
          .upsert(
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
  if (!(job in PERIOD_HOURS)) return json({ error: 'job must be gaps, misses or new-releases' }, 400)
  const db = serviceClient()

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

  const budget = new Budget(db)
  try {
    const result =
      job === 'gaps'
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
    await db.from('maintenance_runs').update({ last_result: summary }).eq('job', job)
    return json(summary)
  } catch (err) {
    console.error(err)
    const message = err instanceof Error ? err.message : 'failed'
    await db
      .from('maintenance_runs')
      .update({ last_result: { error: message } })
      .eq('job', job)
    return json({ error: message }, 500)
  }
})
