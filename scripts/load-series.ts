// Load book series into `series` and `book_series` (migration 20261208100000_authors_series.sql).
//
//   node --env-file=.env.local scripts/load-series.ts wikidata --dir /tmp/series [--dry-run]
//   node --env-file=.env.local scripts/load-series.ts cache [--dry-run]
//
// wikidata: finds the Wikidata items of our books through their Open Library work ID (P648),
//   reads the series they are part of (P179) with each volume's place (P1545), and stores the
//   series that have at least one of our books. Verified, source 'wikidata'. Wikidata answers
//   are saved in --dir so a re-run does not query again.
// cache: turns each series_cache list (Gemini's, matched to our books) into an unverified
//   series (source 'gemini'). Lookups prefer a verified series with the same name, but the
//   Gemini list is kept: it often has volumes the Wikidata list lacks.
// Book links point at the canonical record when the matched record is a duplicate.
import { createClient } from '@supabase/supabase-js'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const dir = flag('dir', '/tmp/series')!
const dry = args.includes('--dry-run')
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})

type Book = { id: string; ol_work_key: string | null; dup_of: string | null; junk: boolean }
type Binding = Record<string, { value: string } | undefined>

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const qid = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

async function sparql(query: string): Promise<Binding[]> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/sparql-results+json',
        'User-Agent': 'SocialBookSeriesLoader/0.1 (book app prototype; batch of series lookups)',
      },
      body: new URLSearchParams({ query }),
      signal: AbortSignal.timeout(90_000),
    }).catch((e: unknown) => {
      if (attempt >= 5) throw e
      return null
    })
    if (!res) {
      await sleep(5000 * attempt)
      continue
    }
    if (res.ok) return ((await res.json()) as { results: { bindings: Binding[] } }).results.bindings
    if (attempt >= 5) throw new Error(`wikidata ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const wait = Number(res.headers.get('retry-after')) || 5 * attempt
    await sleep(wait * 1000)
  }
}

async function allBooks(): Promise<Book[]> {
  const out: Book[] = []
  let last = '00000000-0000-0000-0000-000000000000'
  for (;;) {
    const { data, error } = await db
      .from('books')
      .select('id, ol_work_key, dup_of, junk')
      .gt('id', last)
      .order('id')
      .limit(1000)
    if (error) throw error
    out.push(...(data as Book[]))
    if (!data || data.length < 1000) return out
    last = data.at(-1)!.id
  }
}

/** Cache an expensive step's result as JSON in --dir. */
async function cached<T>(name: string, make: () => Promise<T>): Promise<T> {
  const path = join(dir, name)
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as T
  const v = await make()
  writeFileSync(path, JSON.stringify(v))
  return v
}

type Member = { item: string; ol: string | null; ord: string | null; year: number | null }
type SeriesInfo = {
  qid: string
  name: string
  alt: string[]
  types: string[]
  authorOl: string[]
  members: Member[]
}

// Kinds of "series" that are not a story series: publishers' lines, collections, anthologies.
const NOT_STORY_SERIES = new Set([
  'Q1700470', // monographic series
  'Q2116590', // publisher's series
  'Q19828316', // editorial collection
  'Q105420', // anthology
])

async function wikidata() {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const books = await allBooks()
  const byOl = new Map<string, Book>()
  for (const b of books) if (b.ol_work_key) byOl.set(b.ol_work_key.replace('/works/', ''), b)
  const canonical = (b: Book) => b.dup_of ?? b.id
  const isJunk = new Map(books.map((b) => [b.id, b.junk]))
  console.log(`our books: ${books.length}, with an Open Library work ID: ${byOl.size}`)

  // 1. Which series do our books belong to?
  const seriesIds = await cached('series-ids.json', async () => {
    const keys = [...byOl.keys()]
    const found = new Set<string>()
    for (let i = 0; i < keys.length; i += 400) {
      const values = keys
        .slice(i, i + 400)
        .map((k) => `"${k}"`)
        .join(' ')
      const rows = await sparql(
        `SELECT DISTINCT ?s WHERE { VALUES ?ol { ${values} } ?b wdt:P648 ?ol ; wdt:P179 ?s . }`,
      )
      for (const r of rows) found.add(qid(r.s!.value))
      process.stdout.write(
        `\rbooks checked: ${Math.min(i + 400, keys.length)} of ${keys.length}, series: ${found.size}`,
      )
      await sleep(300)
    }
    console.log()
    return [...found]
  })
  console.log(`series that include at least one of our books: ${seriesIds.length}`)

  // 2. Each series: its names, kind, author and every volume with its place.
  const infos = await cached('series-info.json', async () => {
    // Progress is saved after each batch, so an interrupted run picks up where it stopped.
    const partial = join(dir, 'series-info.partial.json')
    const saved = existsSync(partial)
      ? (JSON.parse(readFileSync(partial, 'utf8')) as { done: number; out: Record<string, SeriesInfo> })
      : { done: 0, out: {} }
    const out = saved.out
    for (let i = saved.done; i < seriesIds.length; i += 50) {
      const values = seriesIds
        .slice(i, i + 50)
        .map((q) => `wd:${q}`)
        .join(' ')
      const head = await sparql(`SELECT ?s ?label ?alt ?type ?aol WHERE { VALUES ?s { ${values} }
        OPTIONAL { ?s rdfs:label ?label FILTER(LANG(?label) = "en") }
        OPTIONAL { ?s skos:altLabel ?alt FILTER(LANG(?alt) = "en") }
        OPTIONAL { ?s wdt:P31 ?type }
        OPTIONAL { ?s wdt:P50 ?a . ?a wdt:P648 ?aol } }`)
      for (const r of head) {
        const q = qid(r.s!.value)
        const s = (out[q] ??= { qid: q, name: '', alt: [], types: [], authorOl: [], members: [] })
        if (r.label && !s.name) s.name = r.label.value
        if (r.alt && !s.alt.includes(r.alt.value)) s.alt.push(r.alt.value)
        if (r.type && !s.types.includes(qid(r.type.value))) s.types.push(qid(r.type.value))
        if (r.aol && !s.authorOl.includes(r.aol.value)) s.authorOl.push(r.aol.value)
      }
      const vols = await sparql(`SELECT ?s ?b ?ol ?ord ?date ?aol WHERE { VALUES ?s { ${values} }
        ?b p:P179 ?st . ?st ps:P179 ?s .
        OPTIONAL { ?st pq:P1545 ?ord }
        OPTIONAL { ?b wdt:P648 ?ol }
        OPTIONAL { ?b wdt:P577 ?date }
        OPTIONAL { ?b wdt:P50 ?a . ?a wdt:P648 ?aol } }`)
      for (const r of vols) {
        const q = qid(r.s!.value)
        const s = (out[q] ??= { qid: q, name: '', alt: [], types: [], authorOl: [], members: [] })
        const item = qid(r.b!.value)
        let m = s.members.find((x) => x.item === item && (x.ol === (r.ol?.value ?? null) || !r.ol))
        if (!m) {
          m = { item, ol: r.ol?.value ?? null, ord: r.ord?.value ?? null, year: null }
          s.members.push(m)
        }
        m.ord ??= r.ord?.value ?? null
        const y = Number(r.date?.value.slice(0, 4))
        if (y && (!m.year || y < m.year)) m.year = y
        if (r.aol && !s.authorOl.includes(r.aol.value)) s.authorOl.push(r.aol.value)
      }
      writeFileSync(partial, JSON.stringify({ done: i + 50, out }))
      process.stdout.write(`\rseries read: ${Math.min(i + 50, seriesIds.length)} of ${seriesIds.length}`)
      await sleep(300)
    }
    console.log()
    return out
  })

  // Some series have no plain English label (Harry Potter's is under 'mul', the label for
  // every language): fall back to that, then British or American English.
  const nameless = Object.values(infos).filter((s) => !s.name)
  if (nameless.length) {
    const rows = await sparql(`SELECT ?s ?l (LANG(?l) AS ?lang) WHERE {
      VALUES ?s { ${nameless.map((s) => `wd:${s.qid}`).join(' ')} }
      ?s rdfs:label ?l FILTER(LANG(?l) IN ("mul", "en-gb", "en-us", "en-ca")) }`)
    const rank = ['mul', 'en-gb', 'en-us', 'en-ca']
    rows.sort((a, b) => rank.indexOf(a.lang!.value) - rank.indexOf(b.lang!.value))
    for (const r of rows) {
      const s = infos[qid(r.s!.value)]
      if (s && !s.name) s.name = r.l!.value
    }
  }

  // 3. Rows to store.
  const { data: authorRows } = await db.from('authors').select('id, ol_author_key').limit(1)
  const haveAuthors = Boolean(authorRows?.length)
  const types = new Map<string, number>()
  let skippedKind = 0
  let skippedNoName = 0
  const series: {
    row: Record<string, unknown>
    links: { book_id: string; position: number | null; position_label: string | null; is_main: boolean }[]
    authorOl: string[]
  }[] = []
  for (const s of Object.values(infos)) {
    s.types.forEach((t) => types.set(t, (types.get(t) ?? 0) + 1))
    if (!s.name) {
      skippedNoName++
      continue
    }
    if (s.types.some((t) => NOT_STORY_SERIES.has(t))) {
      skippedKind++
      continue
    }
    const links = new Map<
      string,
      { book_id: string; position: number | null; position_label: string | null; is_main: boolean }
    >()
    for (const m of s.members) {
      const b = m.ol ? byOl.get(m.ol) : undefined
      if (!b) continue
      const id = canonical(b)
      if (isJunk.get(id)) continue
      const n = m.ord !== null && /^\d{1,4}(\.\d{1,2})?$/.test(m.ord.trim()) ? Number(m.ord) : null
      const link = {
        book_id: id,
        position: n,
        position_label: m.ord !== null && n === null ? m.ord.slice(0, 40) : null,
        is_main: n !== null,
      }
      const prior = links.get(id)
      if (!prior || (prior.position === null && n !== null) || (n !== null && n < prior.position!))
        links.set(id, link)
    }
    if (!links.size) continue
    // Planned volumes: whole-number places only (a 0.5 prequel or a 2a novella is extra).
    const ordinals = new Set(
      s.members.map((m) => m.ord?.trim()).filter((o): o is string => Boolean(o && /^[1-9]\d{0,3}$/.test(o))),
    )
    series.push({
      row: {
        name: s.name.slice(0, 200),
        slug: slugify(s.name) || s.qid.toLowerCase(),
        alt_names: s.alt.filter((a) => a !== s.name).slice(0, 10),
        wikidata_qid: s.qid,
        source: 'wikidata',
        verified: true,
        status: 'unknown',
        planned_volumes: ordinals.size || null,
        updated_at: new Date().toISOString(),
      },
      links: [...links.values()],
      authorOl: s.authorOl,
    })
  }
  // Slugs must be unique: a second series with the same name gets its Wikidata ID appended.
  const slugs = new Set<string>()
  for (const s of series.sort((a, b) => b.links.length - a.links.length)) {
    let slug = s.row.slug as string
    if (slugs.has(slug)) slug = `${slug}-${String(s.row.wikidata_qid).toLowerCase()}`
    s.row.slug = slug
    slugs.add(slug)
  }

  const links = series.reduce((n, s) => n + s.links.length, 0)
  const ordered = series.reduce((n, s) => n + s.links.filter((l) => l.is_main).length, 0)
  console.log(
    `series kinds seen (top): ${JSON.stringify([...types].sort((a, b) => b[1] - a[1]).slice(0, 12))}`,
  )
  console.log(`skipped: ${skippedKind} publisher lines/collections, ${skippedNoName} without an English name`)
  console.log(`series to store: ${series.length}; book links: ${links} (${ordered} with a numbered place)`)
  console.log(`series with 3+ of our books: ${series.filter((s) => s.links.length >= 3).length}`)
  if (dry) return

  const authorId = new Map<string, string>()
  if (haveAuthors) {
    const keys = [...new Set(series.flatMap((s) => s.authorOl).map((k) => `/authors/${k}`))]
    for (let i = 0; i < keys.length; i += 300) {
      const { data, error } = await db
        .from('authors')
        .select('id, ol_author_key')
        .in('ol_author_key', keys.slice(i, i + 300))
      if (error) throw error
      for (const a of data ?? []) authorId.set(a.ol_author_key!, a.id)
    }
  }
  let written = 0
  for (let i = 0; i < series.length; i += 200) {
    const chunk = series.slice(i, i + 200)
    const { data, error } = await db
      .from('series')
      .upsert(
        chunk.map((s) => ({
          ...s.row,
          primary_author_id:
            s.authorOl.map((k) => authorId.get(`/authors/${k}`)).find((id): id is string => Boolean(id)) ??
            null,
        })),
        { onConflict: 'wikidata_qid' },
      )
      .select('id, wikidata_qid')
    if (error) throw error
    const idOf = new Map((data ?? []).map((r) => [r.wikidata_qid, r.id]))
    const rows = chunk.flatMap((s) =>
      s.links.map((l) => ({ ...l, series_id: idOf.get(s.row.wikidata_qid as string)!, source: 'wikidata' })),
    )
    const { error: e2 } = await db.from('book_series').upsert(rows, { onConflict: 'series_id,book_id' })
    if (e2) throw e2
    written += rows.length
    process.stdout.write(
      `\rseries: ${Math.min(i + 200, series.length)} of ${series.length}, links: ${written}`,
    )
  }
  console.log()
}

type CacheRow = {
  key: string
  name: string
  author: string | null
  books: { position: number; title: string; book_id: string | null }[]
  newer_checked_at: string | null
}

async function fromCache() {
  const { data, error } = await db.from('series_cache').select('*')
  if (error) throw error
  const byName = new Map<string, CacheRow & { keys: string[] }>()
  for (const r of (data ?? []) as CacheRow[]) {
    const prior = byName.get(r.name)
    if (prior) prior.keys.push(r.key)
    else byName.set(r.name, { ...r, keys: [r.key] })
  }
  const ids = [...byName.values()].flatMap((r) => r.books.map((b) => b.book_id)).filter(Boolean) as string[]
  const { data: bookRows } = await db.from('books').select('id, dup_of').in('id', ids)
  const canonical = new Map((bookRows ?? []).map((b) => [b.id, b.dup_of ?? b.id]))
  let stored = 0
  let linked = 0
  for (const r of byName.values()) {
    const seen = new Set<string>()
    const links = r.books
      .filter((b) => b.book_id && canonical.has(b.book_id))
      .map((b) => ({ book_id: canonical.get(b.book_id!)!, position: b.position }))
      .filter((l) => (seen.has(l.book_id) ? false : (seen.add(l.book_id), true)))
    console.log(`  ${r.name}: ${links.length} of ${r.books.length} volumes matched to our books`)
    stored++
    linked += links.length
    if (dry) continue
    const alt = [...new Set(r.keys)].filter((k) => k !== r.name.toLowerCase())
    const { data: s, error: e1 } = await db
      .from('series')
      .upsert(
        {
          name: r.name,
          slug: `${slugify(r.name)}-gemini`,
          alt_names: alt,
          source: 'gemini',
          verified: false,
          planned_volumes: r.books.length,
          newer_checked_at: r.newer_checked_at,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'slug' },
      )
      .select('id')
      .single()
    if (e1) throw e1
    if (r.author) {
      const { data: a } = await db
        .rpc('match_authors', { p_query: r.author })
        .limit(1)
        .maybeSingle<{ id: string }>()
      if (a) await db.from('series').update({ primary_author_id: a.id }).eq('id', s.id)
    }
    await db.from('book_series').delete().eq('series_id', s.id)
    const { error: e2 } = await db
      .from('book_series')
      .insert(links.map((l) => ({ ...l, series_id: s.id, source: 'gemini', is_main: true })))
    if (e2) throw e2
  }
  console.log(`series_cache: ${byName.size} series; ${stored} stored as unverified (${linked} book links)`)
}

if (cmd === 'wikidata') await wikidata()
else if (cmd === 'cache') await fromCache()
else console.log('usage: load-series.ts wikidata|cache [--dir <dir>] [--dry-run]')
