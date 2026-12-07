// Series from the `series` field of Open Library editions ("William Warwick novel ; 3",
// "Robert Langdon ; 5", "The Clifton chronicles ; v. 2"), a second source beside Wikidata.
//
//   node --env-file=.env.local scripts/series-from-editions.ts prepare --dir /tmp/olseries
//   node --env-file=.env.local scripts/series-from-editions.ts load --dir /tmp/olseries [--dry-run] [--show "Name,Name"]
//
// prepare: streams the editions dump and keeps, per edition with a series field and a work, the
//   work key, the series strings and whether the edition is in English (edition-series.tsv).
// load: parses each string into a series name and a number, groups by work, and accepts a
//   (series, work, place) only when the editions agree on it: the most common number for the
//   work must come from most of its editions that give one. A series is kept when most of its
//   works share one author (so publishers' lines like "Penguin classics" drop out) and at least
//   two of its works are in our catalogue. Stored with source 'openlibrary'. It is marked
//   verified only when Wikidata or the Gemini list for the same series agrees: same books in the
//   same order where both have them, covering most of each list.
import { createClient } from '@supabase/supabase-js'
import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'

const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const dir = flag('dir', '/tmp/olseries')!
const dry = args.includes('--dry-run')
const show = (flag('show', '') ?? '').split(',').filter(Boolean)
const DUMP = flag('dump', 'https://openlibrary.org/data')

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})

async function* lines(url: string): AsyncGenerator<string> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`)
  const gunzip = Readable.fromWeb(res.body as never).pipe(createGunzip())
  yield* createInterface({ input: gunzip, crlfDelay: Infinity })
}

async function prepare() {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const out = createWriteStream(join(dir, 'edition-series.tsv'))
  let scanned = 0
  let kept = 0
  for await (const line of lines(`${DUMP}/ol_dump_editions_latest.txt.gz`)) {
    if (++scanned % 1_000_000 === 0)
      process.stdout.write(`\reditions scanned: ${scanned}, with a series: ${kept}`)
    if (!line.includes('"series"')) continue
    const e = JSON.parse(line.slice(line.lastIndexOf('\t') + 1))
    const work: string | undefined = e.works?.[0]?.key
    const series = (Array.isArray(e.series) ? e.series : [e.series]).filter(
      (s: unknown): s is string => typeof s === 'string' && s.trim().length > 1,
    )
    if (!work || !series.length) continue
    const langs: string[] = (e.languages ?? []).map((l: { key?: string }) => l?.key ?? '')
    const lang = langs.includes('/languages/eng') ? 'en' : langs.length ? 'other' : '?'
    out.write(
      `${work}\t${lang}\t${series.map((s: string) => s.replace(/[\t\n]+/g, ' ').trim()).join('\u001f')}\n`,
    )
    kept++
  }
  await new Promise((r) => out.end(r))
  console.log(`\reditions scanned: ${scanned}; with a series and a work: ${kept}`)
}

/**
 * "William Warwick novel ; 3" -> { name: 'William Warwick', n: 3 }. Returns null without a
 * number: an edition that only names the series doesn't place the book.
 */
export function parseSeries(raw: string): { name: string; n: number } | null {
  let s = raw
    .replace(/\s+/g, ' ')
    .replace(/[()[\]]/g, ' ')
    .trim()
  const m =
    s.match(
      /^(.*?)(?:[;,:.\-–—#]|\s)\s*(?:(?:v|vol|volume|bk|book|no|nr|number|pt|part|tome|t)\.?\s*)?#?\s*(\d{1,3}(?:\.\d)?)\s*\.?$/i,
    ) ??
    s
      .match(/^(?:(?:book|bk|vol|volume|no)\.?\s*)(\d{1,3})\s*(?:of|in|[:;,\-–—])\s*(?:the\s+)?(.*)$/i)
      ?.slice(0, 3)
      .reverse() ??
    null
  if (!m) return null
  const [name, num] = m.length === 3 && /^\d/.test(m[2] ?? '') ? [m[1], m[2]] : [m[2], m[1]]
  if (!name || !num) return null
  s = name
    .replace(/[;,:.\-–—#\s]+$/g, '')
    .replace(
      /\b(novels?|series|saga|books?|mysteries|mystery|thrillers?|thriller|sequence|trilogy|chronicles?)$/i,
      (w) => (/^(chronicles?|trilogy|saga)$/i.test(w) ? w : ''),
    )
    .replace(/^(the|a)\s+/i, '')
    .trim()
  const n = Number(num)
  if (!s || s.length < 3 || !n || n > 300) return null
  return { name: s, n }
}

const keyOf = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(the )/, '')
    .replace(/ (series|books|novels|saga|sequence|chronicles|chronicle|trilogy)$/, '')
    .trim()

type Book = {
  id: string
  ol_work_key: string | null
  dup_of: string | null
  junk: boolean
  title: string
  first_published: number | null
}

async function pageAll<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = []
  let last = '00000000-0000-0000-0000-000000000000'
  for (;;) {
    const { data, error } = await db
      .from(table)
      .select(`id,${columns}`)
      .gt('id', last)
      .order('id')
      .limit(1000)
    if (error) throw error
    out.push(...(data as unknown as T[]))
    if (!data || data.length < 1000) return out
    last = (data.at(-1) as unknown as { id: string }).id
  }
}

async function load() {
  // 1. Votes: series key -> work -> number -> editions saying so.
  type Votes = { names: Map<string, number>; works: Map<string, Map<number, number>>; english: number }
  const bySeries = new Map<string, Votes>()
  for await (const line of createInterface({ input: createReadStream(join(dir, 'edition-series.tsv')) })) {
    if (!line) continue
    const [work, lang, rest] = line.split('\t')
    for (const raw of rest.split('\u001f')) {
      const p = parseSeries(raw)
      if (!p) continue
      const k = keyOf(p.name)
      if (k.length < 3) continue
      const v = bySeries.get(k) ?? { names: new Map(), works: new Map(), english: 0 }
      bySeries.set(k, v)
      v.names.set(p.name, (v.names.get(p.name) ?? 0) + (lang === 'en' ? 3 : 1))
      const w = v.works.get(work) ?? new Map<number, number>()
      v.works.set(work, w)
      w.set(p.n, (w.get(p.n) ?? 0) + 1)
      if (lang === 'en') v.english++
    }
  }
  console.log(`series names in editions: ${bySeries.size}`)

  // 2. Our books and their authors.
  const books = await pageAll<Book>('books', 'ol_work_key,dup_of,junk,title,first_published')
  const byWork = new Map(books.filter((b) => b.ol_work_key).map((b) => [b.ol_work_key!, b]))
  const byId = new Map(books.map((b) => [b.id, b]))
  const links = await pageAll<{ id: string; book_id: string; author_id: string; role: string }>(
    'book_authors',
    'book_id,author_id,role',
  ).catch(async () => {
    // book_authors has no id column: page by book_id instead.
    const out: { book_id: string; author_id: string; role: string }[] = []
    let last = '00000000-0000-0000-0000-000000000000'
    for (;;) {
      const { data, error } = await db
        .from('book_authors')
        .select('book_id,author_id,role')
        .gt('book_id', last)
        .order('book_id')
        .limit(1000)
      if (error) throw error
      out.push(...(data ?? []))
      if (!data || data.length < 1000)
        return out as { id: string; book_id: string; author_id: string; role: string }[]
      last = data.at(-1)!.book_id
    }
  })
  const firstAuthor = new Map<string, string>()
  for (const l of links) if (l.role === 'author') firstAuthor.set(l.book_id, l.author_id)

  // 3. Accept places the editions agree on; keep series with one main author.
  type Vol = { book_id: string; n: number; votes: number }
  const accepted: { key: string; name: string; vols: Vol[]; author: string | null }[] = []
  let noAuthor = 0
  let tooFew = 0
  for (const [key, v] of bySeries) {
    const vols: Vol[] = []
    for (const [work, nums] of v.works) {
      const b = byWork.get(work)
      if (!b) continue
      const id = b.dup_of ?? b.id
      if (byId.get(id)?.junk) continue
      const total = [...nums.values()].reduce((a, c) => a + c, 0)
      const [n, votes] = [...nums].sort((a, c) => c[1] - a[1])[0]
      if (votes * 2 <= total) continue // editions disagree on this book's place
      vols.push({ book_id: id, n, votes })
    }
    // One book per place and one place per book: the best-supported wins.
    vols.sort((a, c) => c.votes - a.votes)
    const placeTaken = new Set<number>()
    const bookTaken = new Set<string>()
    const clean = vols.filter((x) => {
      if (placeTaken.has(x.n) || bookTaken.has(x.book_id)) return false
      placeTaken.add(x.n)
      bookTaken.add(x.book_id)
      return true
    })
    if (clean.length < 2) {
      tooFew++
      continue
    }
    const authors = new Map<string, number>()
    for (const x of clean) {
      const a = firstAuthor.get(x.book_id)
      if (a) authors.set(a, (authors.get(a) ?? 0) + 1)
    }
    const [top, count] = [...authors].sort((a, c) => c[1] - a[1])[0] ?? [null, 0]
    if (!top || count < clean.length * 0.7) {
      noAuthor++
      continue
    }
    const name = [...v.names].sort((a, c) => c[1] - a[1])[0][0]
    accepted.push({ key, name, vols: clean.sort((a, c) => a.n - c.n), author: top })
  }
  console.log(
    `series with 2+ of our books, places agreed and one main author: ${accepted.length} (dropped: ${tooFew} with under 2 of our books, ${noAuthor} with mixed authors)`,
  )

  // 4. Cross-check against Wikidata and Gemini lists of the same name.
  const existing = await pageAll<{
    id: string
    name: string
    alt_names: string[]
    source: string
    slug: string
  }>('series', 'name,alt_names,source,slug')
  const others = new Map<string, { id: string; source: string }[]>()
  for (const s of existing)
    for (const n of [s.name, ...(s.alt_names ?? [])]) {
      const k = keyOf(n)
      others.set(k, [...(others.get(k) ?? []), { id: s.id, source: s.source }])
    }
  const order = async (seriesId: string) => {
    const { data } = await db
      .from('book_series')
      .select('book_id, position')
      .eq('series_id', seriesId)
      .eq('is_main', true)
      .order('position')
    return (data ?? []).map((r) => r.book_id as string)
  }
  /** Same books in the same order where both lists have them, covering most of each. */
  const agree = (a: string[], b: string[]) => {
    const common = a.filter((x) => b.includes(x))
    if (common.length < 2 || common.length < 0.8 * Math.min(a.length, b.length)) return false
    const inB = b.filter((x) => common.includes(x))
    return common.every((x, i) => inB[i] === x)
  }
  let verified = 0
  const rows: { s: (typeof accepted)[number]; verified: boolean; agreedWith: string[] }[] = []
  for (const s of accepted) {
    const ours = s.vols.map((v) => v.book_id)
    const agreedWith: string[] = []
    for (const o of (others.get(s.key) ?? []).filter((o) => o.source !== 'openlibrary'))
      if (agree(ours, await order(o.id))) agreedWith.push(o.source)
    const ok = agreedWith.length > 0
    if (ok) verified++
    rows.push({ s, verified: ok, agreedWith })
  }
  console.log(`agree with Wikidata or Gemini (verified): ${verified}; unverified: ${rows.length - verified}`)
  for (const want of show) {
    const r = rows.find((x) => x.s.key === keyOf(want) || x.s.key.includes(keyOf(want)))
    if (!r) {
      console.log(`  ${want}: not found in edition data with 2+ of our books`)
      continue
    }
    console.log(
      `  ${want}: "${r.s.name}" ${r.s.vols.length} volumes${r.verified ? `, verified (agrees with ${r.agreedWith.join(', ')})` : ', unverified'}: ` +
        r.s.vols.map((v) => `${v.n}. ${byId.get(v.book_id)?.title}`).join(' | '),
    )
  }
  if (dry) return

  const slug = (k: string) => `${k.replace(/ /g, '-').slice(0, 80)}-ol`
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const { data, error } = await db
      .from('series')
      .upsert(
        chunk.map((r) => ({
          name: r.s.name.slice(0, 200),
          slug: slug(r.s.key),
          source: 'openlibrary',
          verified: r.verified,
          primary_author_id: r.s.author,
          planned_volumes: Math.max(...r.s.vols.map((v) => v.n)),
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'slug' },
      )
      .select('id, slug')
    if (error) throw error
    const idOf = new Map((data ?? []).map((d) => [d.slug as string, d.id as string]))
    const ids = [...idOf.values()]
    await db.from('book_series').delete().in('series_id', ids)
    const { error: e2 } = await db.from('book_series').insert(
      chunk.flatMap((r) =>
        r.s.vols.map((v) => ({
          series_id: idOf.get(slug(r.s.key))!,
          book_id: v.book_id,
          position: v.n,
          is_main: Number.isInteger(v.n),
          source: 'openlibrary',
        })),
      ),
    )
    if (e2) throw e2
    process.stdout.write(`\rstored ${Math.min(i + 200, rows.length)} of ${rows.length}`)
  }
  console.log()
}

if (cmd === 'prepare') await prepare()
else if (cmd === 'load') await load()
else console.log('usage: series-from-editions.ts prepare|load --dir <dir> [--dry-run] [--show names]')
