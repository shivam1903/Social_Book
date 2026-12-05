// Bulk-import popular works from the Open Library data dumps into `books`.
// Streams the dumps from archive.org (nothing big is saved), keeps works that
// readers have shelved or rated at least --min times, and inserts the ones we
// don't have yet. Existing rows are left alone. No embeddings here: they are
// filled lazily (book page, refresh-recs, discover) or with --embed-top.
//
//   node --env-file=.env.local scripts/import-openlibrary.ts prepare --dir /tmp/ol --min 5
//   node --env-file=.env.local scripts/import-openlibrary.ts load --dir /tmp/ol --min 20 [--dry-run]
//
// prepare writes popularity.tsv, works.jsonl and authors.tsv into --dir (about 300 MB at --min 5).
import { createClient } from '@supabase/supabase-js'
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { dedupeKey, isJunk } from '../supabase/functions/_shared/dedupe.ts'

const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const dir = flag('dir', '/tmp/ol')!
const min = Number(flag('min', '20'))
const DUMP = flag('dump', 'https://openlibrary.org/data')

async function* lines(url: string): AsyncGenerator<string> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`)
  const gunzip = Readable.fromWeb(res.body as never).pipe(createGunzip())
  yield* createInterface({ input: gunzip, crlfDelay: Infinity })
}

async function prepare() {
  // 1. How many readers shelved or rated each work.
  const counts = new Map<string, number>()
  for (const name of ['reading-log', 'ratings']) {
    for await (const line of lines(`${DUMP}/ol_dump_${name}_latest.txt.gz`)) {
      const key = line.slice(0, line.indexOf('\t'))
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const pop = createWriteStream(join(dir, 'popularity.tsv'))
  for (const [k, n] of counts) pop.write(`${k}\t${n}\n`)
  pop.end()
  console.log(`popularity: ${counts.size} works`)

  // 2. The works themselves, compacted.
  const out = createWriteStream(join(dir, 'works.jsonl'))
  const authors = new Set<string>()
  const text = (d: unknown) =>
    typeof d === 'string' ? d : ((d as { value?: string } | undefined)?.value ?? '')
  let kept = 0
  for await (const line of lines(`${DUMP}/ol_dump_works_latest.txt.gz`)) {
    const t1 = line.indexOf('\t')
    const key = line.slice(t1 + 1, line.indexOf('\t', t1 + 1))
    const n = counts.get(key)
    if (!n || n < min) continue
    const w = JSON.parse(line.slice(line.lastIndexOf('\t') + 1))
    if (!w.title) continue
    const a: string[] = (w.authors ?? [])
      .map((x: { author?: { key?: string }; key?: string }) => x?.author?.key ?? x?.key)
      .filter(Boolean)
      .slice(0, 4)
    a.forEach((k) => authors.add(k))
    out.write(
      JSON.stringify({
        k: key,
        t: w.subtitle && w.title.length < 60 ? `${w.title}: ${w.subtitle}` : w.title,
        a,
        s: (w.subjects ?? []).filter((s: unknown) => typeof s === 'string' && !/[:=_]/.test(s)).slice(0, 15),
        c: (w.covers ?? []).find((c: number) => c > 0) ?? null,
        y: Number(String(w.first_publish_date ?? '').match(/\d{4}/)?.[0]) || null,
        d: text(w.description).replace(/\s+/g, ' ').trim().slice(0, 700) || null,
        p: n,
      }) + '\n',
    )
    kept++
  }
  out.end()
  console.log(`works: ${kept}`)

  // 3. Names for the authors those works mention.
  const names = createWriteStream(join(dir, 'authors.tsv'))
  for await (const line of lines(`${DUMP}/ol_dump_authors_latest.txt.gz`)) {
    const t1 = line.indexOf('\t')
    const key = line.slice(t1 + 1, line.indexOf('\t', t1 + 1))
    if (!authors.has(key)) continue
    const name = JSON.parse(line.slice(line.lastIndexOf('\t') + 1)).name
    if (name) names.write(`${key}\t${String(name).replace(/\s+/g, ' ')}\n`)
  }
  names.end()
  console.log('authors: done')
}

async function load() {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  })
  const dry = args.includes('--dry-run')
  const authorName = new Map<string, string>()
  if (existsSync(join(dir, 'authors.tsv')))
    for (const line of readFileSync(join(dir, 'authors.tsv'), 'utf8').split('\n')) {
      const [k, name] = line.split('\t')
      if (k && name) authorName.set(k, name)
    }

  type W = {
    k: string
    t: string
    a: string[]
    s: string[]
    c: number | null
    y: number | null
    d: string | null
    p: number
  }
  let batch: W[] = []
  let seen = 0
  let inserted = 0
  const flush = async () => {
    if (!batch.length) return
    const rows = batch
      .map((w) => ({
        ol_work_key: w.k,
        title: w.t.slice(0, 500),
        authors: w.a.map((k) => authorName.get(k)).filter((n): n is string => Boolean(n)),
        subjects: w.s,
        cover_url: w.c ? `https://covers.openlibrary.org/b/id/${w.c}-M.jpg` : null,
        first_published: w.y && w.y > 0 && w.y <= new Date().getFullYear() + 1 ? w.y : null,
        description: w.d,
        popularity: w.p,
      }))
      // Without an author or a cover a result is hard to recognise; skip those.
      .filter((r) => r.authors.length && (r.cover_url || r.popularity >= 50))
    batch = []
    if (dry || !rows.length) return void (inserted += rows.length)
    for (let attempt = 1; ; attempt++) {
      const { error, count } = await db
        .from('books')
        .upsert(rows, { onConflict: 'ol_work_key', ignoreDuplicates: true, count: 'exact' })
      if (!error) {
        inserted += count ?? 0
        return
      }
      if (attempt >= 4) throw error
      await new Promise((r) => setTimeout(r, 2000 * attempt))
    }
  }

  // Read every qualifying work first, so that when Open Library has several records of one
  // book (same title and author) only the most-read one is loaded, and omnibus, adaptation
  // and summary records are left out. The database trigger also points any record of a book
  // we already have at the existing row (dup_of).
  const all: W[] = []
  for await (const line of createInterface({ input: createReadStream(join(dir, 'works.jsonl')) })) {
    if (!line) continue
    const w = JSON.parse(line) as W
    if (w.p >= min) all.push(w)
  }
  all.sort((a, b) => b.p - a.p)
  const keys = new Set<string>()
  let dupes = 0
  let junk = 0
  for (const w of all) {
    const names = w.a.map((k) => authorName.get(k)).filter((n): n is string => Boolean(n))
    if (isJunk(w.t, names)) {
      junk++
      continue
    }
    const k = dedupeKey(w.t, names)
    if (k && keys.has(k)) {
      dupes++
      continue
    }
    if (k) keys.add(k)
    seen++
    batch.push(w)
    if (batch.length === 500) {
      await flush()
      process.stdout.write(`\r${seen} read, ${inserted} ${dry ? 'would be added' : 'added'}`)
    }
  }
  await flush()
  console.log(`\r${seen} read, ${inserted} ${dry ? 'would be added' : 'added'}`)
  console.log(
    `skipped ${dupes} duplicate records of the same book and ${junk} omnibus/summary/no-author records`,
  )
}

if (cmd === 'prepare') await prepare()
else if (cmd === 'load') await load()
else console.log('usage: import-openlibrary.ts prepare|load --dir <dir> --min <n> [--dry-run]')
