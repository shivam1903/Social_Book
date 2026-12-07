// Grow the catalogue by author and by series, inside a database size budget.
//
//   node --env-file=.env.local scripts/grow-catalog.ts prepare --dir /tmp/grow --series /tmp/series
//   node --env-file=.env.local scripts/grow-catalog.ts load --dir /tmp/grow --max-mb 420 [--batch 1000] [--dry-run]
//
// prepare: streams the Open Library reading-log, ratings and works dumps (nothing big is saved) and
//   writes candidates.jsonl: works we don't have yet that are credited to an author in `authors`,
//   or that are a volume of a series in `series` (from scripts/load-series.ts's Wikidata answers
//   in --series), with their readers count.
// load: most-wanted first (priority authors and series volumes, then most-read), in batches:
//   checks each batch for an English edition (Open Library lang=en search; works with no English
//   edition are skipped, foreign titles get their English one), skips junk and books we already
//   have under another record, inserts, links book_authors and book_series, embeds the batch on
//   this machine (scripts/embed-local.ts) and checks pg_database_size before the next batch.
//   Stops before --max-mb. Every inserted id is appended to inserted-ids.txt in --dir, so a run
//   can be undone with one delete.
import { createClient } from '@supabase/supabase-js'
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { mayBeForeign, type EditionDoc } from '../supabase/functions/_shared/english.ts'
import { dedupeKey, isJunk } from '../supabase/functions/_shared/dedupe.ts'

const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const dir = flag('dir', '/tmp/grow')!
const seriesDir = flag('series', '/tmp/series')!
const maxMb = Number(flag('max-mb', '420'))
const batchSize = Number(flag('batch', '1000'))
const dry = args.includes('--dry-run')
const maxBatches = Number(flag('batches', '0'))
const DUMP = flag('dump', 'https://openlibrary.org/data')
const UA = process.env.OPENLIBRARY_USER_AGENT ?? 'SocialBook/0.1 (catalogue script)'
// Authors whose missing books come first (names as in `authors`).
const PRIORITY = (flag('priority', 'Jeffrey Archer,Dan Brown,Lee Child,James S. A. Corey') ?? '').split(',')

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})

type Cand = {
  k: string // /works/OL..W
  t: string
  a: string[] // author keys, credit order
  s: string[]
  c: number | null
  y: number | null
  d: string | null
  p: number // readers who shelved or rated it
  series?: boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function retry<T>(fn: () => PromiseLike<T>, tries = 8): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fn()
      // Supabase calls report errors (like a statement timeout) in the result: retry those too.
      const err = (r as { error?: { message?: string } | null } | null)?.error
      if (err) throw new Error(err.message ?? String(err))
      return r
    } catch (e) {
      if (attempt >= tries) throw e
      console.warn(`\n${(e as Error).message ?? e}; retrying`)
      await sleep(Math.min(3000 * attempt, 60_000))
    }
  }
}

async function* lines(url: string): AsyncGenerator<string> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`)
  const gunzip = Readable.fromWeb(res.body as never).pipe(createGunzip())
  yield* createInterface({ input: gunzip, crlfDelay: Infinity })
}

async function pageAll<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = []
  let last = '00000000-0000-0000-0000-000000000000'
  for (;;) {
    const { data, error } = await retry(async () =>
      db.from(table).select(`id,${columns}`).gt('id', last).order('id').limit(1000),
    )
    if (error) throw error
    out.push(...(data as T[]))
    if (!data || data.length < 1000) return out
    last = (data.at(-1) as unknown as { id: string }).id
  }
}

async function prepare() {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const have = new Set(
    (await pageAll<{ ol_work_key: string | null }>('books', 'ol_work_key')).map((b) => b.ol_work_key),
  )
  const authorKeys = new Set(
    (await pageAll<{ ol_author_key: string | null }>('authors', 'ol_author_key')).map((a) => a.ol_author_key),
  )
  // Series volumes we lack, from load-series.ts's saved Wikidata answers.
  const seriesWorks = new Set<string>()
  const infoPath = join(seriesDir, 'series-info.json')
  if (existsSync(infoPath)) {
    const infos = JSON.parse(readFileSync(infoPath, 'utf8')) as Record<
      string,
      { members: { ol: string | null; ord: string | null }[] }
    >
    for (const s of Object.values(infos))
      for (const m of s.members)
        if (m.ol && /^OL\d+W$/.test(m.ol) && m.ord && !have.has(`/works/${m.ol}`))
          seriesWorks.add(`/works/${m.ol}`)
  }
  console.log(
    `have ${have.size} works, ${authorKeys.size} authors; missing series volumes: ${seriesWorks.size}`,
  )

  const counts = new Map<string, number>()
  for (const name of ['reading-log', 'ratings']) {
    for await (const line of lines(`${DUMP}/ol_dump_${name}_latest.txt.gz`)) {
      const key = line.slice(0, line.indexOf('\t'))
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    console.log(`${name}: ${counts.size} works so far`)
  }

  const out = createWriteStream(join(dir, 'candidates.jsonl'))
  const text = (d: unknown) =>
    typeof d === 'string' ? d : ((d as { value?: string } | undefined)?.value ?? '')
  let kept = 0
  let scanned = 0
  for await (const line of lines(`${DUMP}/ol_dump_works_latest.txt.gz`)) {
    if (++scanned % 1_000_000 === 0) process.stdout.write(`\rworks scanned: ${scanned}, kept: ${kept}`)
    const t1 = line.indexOf('\t')
    const key = line.slice(t1 + 1, line.indexOf('\t', t1 + 1))
    if (have.has(key)) continue
    const isSeries = seriesWorks.has(key)
    // Cheap test before parsing: any of our authors' keys in the record.
    if (!isSeries) {
      const m = line.match(/\/authors\/OL\d+A/g)
      if (!m || !m.some((k) => authorKeys.has(k))) continue
    }
    const w = JSON.parse(line.slice(line.lastIndexOf('\t') + 1))
    if (!w.title) continue
    const a: string[] = (w.authors ?? [])
      .map((x: { author?: { key?: string }; key?: string }) => x?.author?.key ?? x?.key)
      .filter(Boolean)
      .slice(0, 4)
    if (!isSeries && !a.some((k) => authorKeys.has(k))) continue
    out.write(
      JSON.stringify({
        k: key,
        t: w.subtitle && w.title.length < 60 ? `${w.title}: ${w.subtitle}` : w.title,
        a,
        s: (w.subjects ?? []).filter((s: unknown) => typeof s === 'string' && !/[:=_]/.test(s)).slice(0, 15),
        c: (w.covers ?? []).find((c: number) => c > 0) ?? null,
        y: Number(String(w.first_publish_date ?? '').match(/\d{4}/)?.[0]) || null,
        d: text(w.description).replace(/\s+/g, ' ').trim().slice(0, 700) || null,
        p: counts.get(key) ?? 0,
        ...(isSeries ? { series: true } : {}),
      } satisfies Cand) + '\n',
    )
    kept++
  }
  await new Promise((r) => out.end(r))
  console.log(`\rworks scanned: ${scanned}; candidates: ${kept}`)
}

async function dbSizeMb(): Promise<number> {
  const { data, error } = await retry(async () => db.rpc('database_size_mb'))
  if (error) throw error
  return Number(data)
}

/** Best English edition of each work (Open Library search, lang=en), 100 works per request. */
async function editions(keys: string[]): Promise<Map<string, EditionDoc>> {
  const q = `key:(${keys.map((k) => `"${k}"`).join(' OR ')})`
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,editions,editions.title,editions.language&lang=en&limit=${keys.length}`
  const body = await retry(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`Open Library ${res.status}`)
    return (await res.json()) as { docs: { key: string; editions?: { docs?: EditionDoc[] } }[] }
  })
  return new Map(body.docs.flatMap((d) => (d.editions?.docs?.[0] ? [[d.key, d.editions.docs[0]]] : [])))
}

// Omnibus and bundle records that isJunk misses: "A Matter of Honour; Shall We Tell the
// President?", "Series 1-5 Collection", "Select Editions", "Three Jack Reacher Novellas".
const isCollection = (t: string) =>
  /;|\b(omnibus|collections?|bundle|box(ed)? set|select ?editions|condensed|reader'?s digest|novellas|cd|audio ?book|books? \d+ ?[-–&] ?\d+|\d+ books|best .* of (the year )?\d{4})\b/i.test(
    t,
  ) || /\w{3,}\. [A-Z][a-z]+/.test(t) // "A matter of honour. Twelve red herrings"

async function load() {
  const authors = await pageAll<{ id: string; ol_author_key: string | null; name: string }>(
    'authors',
    'ol_author_key,name',
  )
  const authorByKey = new Map(authors.filter((a) => a.ol_author_key).map((a) => [a.ol_author_key!, a]))
  const priorityKeys = new Set(authors.filter((a) => PRIORITY.includes(a.name)).map((a) => a.ol_author_key))
  const existing = await pageAll<{ dedupe_key: string | null }>('books', 'dedupe_key')
  const keys = new Set(existing.map((b) => b.dedupe_key).filter(Boolean))

  // Series membership of candidate works, for book_series links.
  type Member = { ol: string | null; ord: string | null }
  const infos = existsSync(join(seriesDir, 'series-info.json'))
    ? (JSON.parse(readFileSync(join(seriesDir, 'series-info.json'), 'utf8')) as Record<
        string,
        { members: Member[] }
      >)
    : {}
  const seriesOf = new Map<string, { qid: string; ord: string }[]>()
  for (const [qid, s] of Object.entries(infos))
    for (const m of s.members)
      if (m.ol && m.ord)
        seriesOf.set(`/works/${m.ol}`, [...(seriesOf.get(`/works/${m.ol}`) ?? []), { qid, ord: m.ord }])
  const { data: seriesRows } = await db
    .from('series')
    .select('id, wikidata_qid')
    .not('wikidata_qid', 'is', null)
  const seriesId = new Map((seriesRows ?? []).map((r) => [r.wikidata_qid as string, r.id as string]))

  const all: Cand[] = []
  for await (const line of createInterface({ input: createReadStream(join(dir, 'candidates.jsonl')) }))
    if (line) all.push(JSON.parse(line) as Cand)
  const names = (c: Cand) => c.a.map((k) => authorByKey.get(k)?.name).filter((n): n is string => Boolean(n))
  const tier = (c: Cand) => (c.a.some((k) => priorityKeys.has(k)) ? 0 : c.series ? 1 : 2)
  // Recognisable records only, as in import-openlibrary.ts: an author name, and a cover or a
  // following. Priority authors' and series volumes need any reader at all, others at least two.
  const usable = all
    // Priority authors' books and series volumes may be brand new: no readers or cover yet.
    .filter((c) => names(c).length && names(c).length <= 2) // 3+ credited authors: an anthology
    .filter((c) => tier(c) < 2 || (c.p >= 2 && (c.c || c.p >= 50)))
    .filter((c) => !isJunk(c.t, names(c)) && !isCollection(c.t))
    // Announcements, not books yet: "Untitled", "Reacher 30", "Untitled Expanse Novella 3".
    .filter(
      (c) =>
        !/^(untitled|tba|tbc)\b/i.test(c.t) &&
        !((c.p === 0 || tier(c) < 2) && /^(\S+ ){0,2}(book )?\d{1,2}$/i.test(c.t)),
    )
    .sort((a, b) => tier(a) - tier(b) || b.p - a.p)
  console.log(
    `candidates: ${all.length}; usable: ${usable.length} (priority authors ${usable.filter((c) => tier(c) === 0).length}, series volumes ${usable.filter((c) => tier(c) === 1).length})`,
  )

  const log = join(dir, 'inserted-ids.txt')
  const candByKey = new Map(all.map((c) => [c.k, c]))
  /** book_authors and book_series rows for inserted books (idempotent). */
  async function linkBooks(added: { id: string; ol_work_key: string }[]) {
    const byKey = candByKey
    // Links: authors in credit order, series volumes with their place.
    const links = added.flatMap((r) => {
      const seen = new Set<string>()
      return byKey
        .get(r.ol_work_key)!
        .a.map((k) => authorByKey.get(k))
        .filter((a): a is NonNullable<typeof a> => Boolean(a) && !seen.has(a!.id) && Boolean(seen.add(a!.id)))
        .map((a, n) => ({
          book_id: r.id,
          author_id: a.id,
          role: n === 0 ? 'author' : 'co_author',
          ord: n + 1,
        }))
    })
    if (links.length) {
      const { error } = await retry(async () =>
        db
          .from('book_authors')
          .upsert(links, { onConflict: 'book_id,author_id,role', ignoreDuplicates: true }),
      )
      if (error) throw error
    }
    const vols = added.flatMap((r) =>
      (seriesOf.get(r.ol_work_key) ?? [])
        .filter((s) => seriesId.has(s.qid))
        .map((s) => {
          const n = /^\d{1,4}(\.\d{1,2})?$/.test(s.ord.trim()) ? Number(s.ord) : null
          return {
            series_id: seriesId.get(s.qid)!,
            book_id: r.id,
            position: n,
            position_label: n === null ? s.ord.slice(0, 40) : null,
            is_main: n !== null,
            source: 'wikidata',
          }
        }),
    )
    if (vols.length) {
      const { error } = await retry(async () =>
        db.from('book_series').upsert(vols, { onConflict: 'series_id,book_id', ignoreDuplicates: true }),
      )
      if (error) throw error
    }

    return { authors: links.length, series: vols.length }
  }
  // Books a stopped run inserted but didn't link yet.
  if (existsSync(log) && args.includes('--relink')) {
    const ids = [...new Set(readFileSync(log, 'utf8').split('\n').filter(Boolean))]
    let n = 0
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await retry(async () =>
        db
          .from('books')
          .select('id, ol_work_key')
          .in('id', ids.slice(i, i + 200)),
      )
      const r = await linkBooks((data ?? []) as { id: string; ol_work_key: string }[])
      n += r.authors
    }
    console.log(`relinked ${ids.length} logged books (${n} author links, existing ones kept)`)
  }
  let size = await dbSizeMb()
  console.log(`database: ${size} MB, budget ${maxMb} MB`)
  let inserted = 0
  let foreign = 0
  let dupes = 0
  for (let i = 0; i < usable.length; i += batchSize) {
    // Room for the batch: about 3.5 KB a book with its vector and index entry, plus a margin.
    if (maxBatches && i / batchSize >= maxBatches) break
    if (size + (batchSize * 3.5) / 1024 + 5 > maxMb) {
      console.log(`stopping: ${size} MB now, the next batch could pass ${maxMb} MB`)
      break
    }
    // Records of books we already have are skipped here, before asking Open Library anything.
    const batch = usable.slice(i, i + batchSize).filter((c) => {
      const k = dedupeKey(c.t, names(c))
      if (k && keys.has(k)) {
        dupes++
        return false
      }
      return true
    })
    const rows: Record<string, unknown>[] = []
    for (let j = 0; j < batch.length; j += 100) {
      const part = batch.slice(j, j + 100)
      const eds = await editions(part.map((c) => c.k))
      for (const c of part) {
        const ed = eds.get(c.k)
        const n = names(c)
        // Only works with an English edition. Translations recorded as their own work
        // ("Leviathan erwacht") have none, or carry the English title on their English edition:
        // the book is then known by that title, and is often one we already have.
        if (!ed?.language?.includes('eng')) {
          foreign++
          continue
        }
        // A foreign-looking work title gets its English edition's title. Either way, a record
        // whose English edition is a book we have is a duplicate.
        const edTitle = ed.title?.trim()
        const edKey = edTitle ? dedupeKey(edTitle, n) : null
        if (edKey && keys.has(edKey)) {
          dupes++
          continue
        }
        const en =
          edTitle && edTitle.length < 200 && mayBeForeign(c.t)
            ? { title: edTitle, original_title: c.t }
            : { title: c.t, original_title: null }
        // Two of the author's books in one volume: "First Among Equals & Cat O Nine Tales".
        const parts = en.title.split(/\s*(?:&|\/|\band\b|\+)\s*/i).filter((x) => x.length > 3)
        if (parts.length >= 2 && parts.filter((x) => keys.has(dedupeKey(x, n) ?? '')).length >= 1) {
          dupes++
          continue
        }
        if (isCollection(en.title) || isJunk(en.title, n) || mayBeForeign(en.title)) {
          foreign++
          continue
        }
        const k = dedupeKey(en.title, n)
        if (k && keys.has(k)) {
          dupes++
          continue
        }
        if (k) keys.add(k)
        rows.push({
          ol_work_key: c.k,
          title: en.title.slice(0, 500),
          original_title: en.original_title,
          authors: n,
          subjects: c.s,
          cover_url: c.c ? `https://covers.openlibrary.org/b/id/${c.c}-M.jpg` : null,
          first_published: c.y && c.y > 0 && c.y <= new Date().getFullYear() + 1 ? c.y : null,
          description: c.d,
          popularity: c.p,
        })
      }
      await sleep(500)
    }
    if (dry) {
      if (args.includes('--show'))
        for (const r of rows.slice(0, 40))
          console.log(
            `  + ${r.title} [${(r.authors as string[]).join('; ')}] ${r.first_published ?? ''}${r.original_title ? ` (was ${r.original_title})` : ''}`,
          )
      inserted += rows.length
      console.log(
        `batch ${i / batchSize + 1}: would add ${rows.length} (so far skipped ${foreign} not English, ${dupes} already here)`,
      )
      if (maxBatches && i / batchSize + 1 >= maxBatches) break
      continue
    }
    const added: { id: string; ol_work_key: string }[] = []
    for (let j = 0; j < rows.length; j += 100) {
      const { data, error } = await retry(async () =>
        db
          .from('books')
          .upsert(rows.slice(j, j + 100), { onConflict: 'ol_work_key', ignoreDuplicates: true })
          .select('id, ol_work_key'),
      )
      if (error) throw error
      added.push(...((data ?? []) as { id: string; ol_work_key: string }[]))
    }
    appendFileSync(log, added.map((r) => r.id).join('\n') + (added.length ? '\n' : ''))
    inserted += added.length

    const linked = await linkBooks(added)

    // Vectors for the new books (the most-read books without one go first).
    const r = spawnSync(
      process.execPath,
      ['--env-file=.env.local', 'scripts/embed-local.ts', '--max', String(added.length + 64)],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    )
    if (r.status !== 0) throw new Error('embed-local failed')
    size = await dbSizeMb()
    console.log(
      `batch ${i / batchSize + 1}: added ${added.length} (${linked.authors} author links, ${linked.series} series links); total ${inserted}; database ${size} MB`,
    )
  }
  console.log(`added ${inserted}; skipped ${foreign} without an English edition, ${dupes} we already have`)
}

if (cmd === 'prepare') await prepare()
else if (cmd === 'load') await load()
else
  console.log('usage: grow-catalog.ts prepare|load --dir <dir> [--series <dir>] [--max-mb 420] [--dry-run]')
