// Backfill `authors` and `book_authors` for the books we already have, from the Open Library
// works and authors dumps (streamed from archive.org like scripts/import-openlibrary.ts; only
// the small extracts are saved). Needs migration 20261208100000_authors_series.sql for `load`.
//
//   node --env-file=.env.local scripts/backfill-authors.ts prepare --dir /tmp/ol-authors
//   node --env-file=.env.local scripts/backfill-authors.ts load --dir /tmp/ol-authors --dry-run
//   node --env-file=.env.local scripts/backfill-authors.ts load --dir /tmp/ol-authors
//
// prepare: reads our books' Open Library work keys from the database (read-only), then writes
//   work-authors.jsonl  one line per work of ours: its author keys and roles, in credit order
//   authors.jsonl       one line per author those works name: names, dates, bio, Wikidata ID
// load: one authors row per Open Library author key (authors that share a Wikidata ID become one
//   row, the other names kept in alt_names), then a book_authors row per book and author.
//   Books without an Open Library work key are linked by exact author name when exactly one
//   author has that name. Existing rows are left alone, so it is safe to run again.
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
const dir = flag('dir', '/tmp/ol-authors')!
const DUMP = flag('dump', 'https://openlibrary.org/data')
const dry = args.includes('--dry-run')

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})

type Book = { id: string; ol_work_key: string | null; authors: string[]; popularity: number }
type Credit = { key: string; role: string | null }
type WorkLine = { k: string; a: Credit[] }
type AuthorLine = {
  k: string
  name: string
  alt: string[]
  born: number | null
  died: number | null
  bio: string | null
  photo: number | null
  qid: string | null
}
type Role = 'author' | 'co_author' | 'editor' | 'translator' | 'illustrator'

async function* lines(url: string): AsyncGenerator<string> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`)
  const gunzip = Readable.fromWeb(res.body as never).pipe(createGunzip())
  yield* createInterface({ input: gunzip, crlfDelay: Infinity })
}

async function* fileLines(path: string): AsyncGenerator<string> {
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity }))
    if (line) yield line
}

async function allBooks(): Promise<Book[]> {
  const out: Book[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('books')
      .select('id, ol_work_key, authors, popularity')
      .order('id')
      .range(from, from + 999)
    if (error) throw error
    out.push(...(data as Book[]))
    if (!data || data.length < 1000) return out
  }
}

const text = (d: unknown) =>
  typeof d === 'string' ? d : ((d as { value?: string } | undefined)?.value ?? '')
const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
const year = (s: unknown) => {
  const y = Number(String(s ?? '').match(/\b(\d{3,4})\b/)?.[1])
  return y && y > 0 && y <= new Date().getFullYear() ? y : null
}

async function prepare() {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const books = await allBooks()
  const ours = new Set(books.map((b) => b.ol_work_key).filter((k): k is string => Boolean(k)))
  console.log(`our books: ${books.length}, with an Open Library work key: ${ours.size}`)

  // 1. Author keys (and roles) of our works, in credit order.
  const out = createWriteStream(join(dir, 'work-authors.jsonl'))
  const wanted = new Set<string>()
  let found = 0
  for await (const line of lines(`${DUMP}/ol_dump_works_latest.txt.gz`)) {
    const t1 = line.indexOf('\t')
    const key = line.slice(t1 + 1, line.indexOf('\t', t1 + 1))
    if (!ours.has(key)) continue
    const w = JSON.parse(line.slice(line.lastIndexOf('\t') + 1))
    const a: Credit[] = []
    for (const x of w.authors ?? []) {
      const k: string | undefined = x?.author?.key ?? x?.key
      if (!k || a.some((c) => c.key === k)) continue
      a.push({ key: k, role: typeof x?.role === 'string' ? clean(x.role) : null })
      wanted.add(k)
    }
    out.write(JSON.stringify({ k: key, a } satisfies WorkLine) + '\n')
    if (++found % 5000 === 0) process.stdout.write(`\rworks: ${found}`)
  }
  await new Promise((r) => out.end(r))
  console.log(`\rworks found in the dump: ${found} of ${ours.size}; author keys: ${wanted.size}`)

  // 2. Those authors.
  const names = createWriteStream(join(dir, 'authors.jsonl'))
  let kept = 0
  for await (const line of lines(`${DUMP}/ol_dump_authors_latest.txt.gz`)) {
    const t1 = line.indexOf('\t')
    const key = line.slice(t1 + 1, line.indexOf('\t', t1 + 1))
    if (!wanted.has(key)) continue
    const a = JSON.parse(line.slice(line.lastIndexOf('\t') + 1))
    const name = clean(a.name || a.personal_name)
    if (!name) continue
    const alt = [a.personal_name, a.fuller_name, ...(a.alternate_names ?? [])]
      .map(clean)
      .filter((n, i, all) => n && n !== name && all.indexOf(n) === i)
      .slice(0, 20)
    const qid = String(a.remote_ids?.wikidata ?? '').match(/^Q\d+$/)?.[0] ?? null
    names.write(
      JSON.stringify({
        k: key,
        name,
        alt,
        born: year(a.birth_date),
        died: year(a.death_date),
        bio: clean(text(a.bio)).slice(0, 1500) || null,
        photo: (a.photos ?? []).find((p: number) => p > 0) ?? null,
        qid,
      } satisfies AuthorLine) + '\n',
    )
    kept++
  }
  await new Promise((r) => names.end(r))
  console.log(`authors written: ${kept} of ${wanted.size} keys (the rest are redirects or deleted)`)
}

const toRole = (r: string | null, ord: number): Role => {
  const s = (r ?? '').toLowerCase()
  if (/translat/.test(s)) return 'translator'
  if (/illustr|artist|drawing/.test(s)) return 'illustrator'
  if (/\bed(itor|\.)|compil/.test(s)) return 'editor'
  return ord === 1 ? 'author' : 'co_author'
}

// 'Jeffrey Archer' -> 'Archer, Jeffrey'; leaves single names and 'X, Y' as they are.
const sortName = (name: string) => {
  if (name.includes(',') || !name.includes(' ')) return name
  const parts = name.split(' ')
  const tail = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts.at(-1)!) ? parts.splice(-2) : parts.splice(-1)
  return `${tail.join(' ')}, ${parts.join(' ')}`
}

async function load() {
  const books = await allBooks()
  const byKey = new Map<string, Book>()
  for (const b of books) if (b.ol_work_key) byKey.set(b.ol_work_key, b)

  const authors = new Map<string, AuthorLine>()
  for await (const line of fileLines(join(dir, 'authors.jsonl'))) {
    const a = JSON.parse(line) as AuthorLine
    authors.set(a.k, a)
  }

  // Authors that share a Wikidata ID are one person: the key with the most of our books wins.
  const works: WorkLine[] = []
  const bookCount = new Map<string, number>()
  const pop = new Map<string, number>()
  for await (const line of fileLines(join(dir, 'work-authors.jsonl'))) {
    const w = JSON.parse(line) as WorkLine
    const b = byKey.get(w.k)
    if (!b) continue
    works.push(w)
    for (const c of w.a) {
      bookCount.set(c.key, (bookCount.get(c.key) ?? 0) + 1)
      pop.set(c.key, (pop.get(c.key) ?? 0) + (b.popularity ?? 0))
    }
  }
  const canonical = new Map<string, string>() // OL key -> OL key of its row
  const byQid = new Map<string, string[]>()
  for (const a of authors.values()) if (a.qid) byQid.set(a.qid, [...(byQid.get(a.qid) ?? []), a.k])
  let merged = 0
  for (const keys of byQid.values()) {
    if (keys.length < 2) continue
    keys.sort((x, y) => (bookCount.get(y) ?? 0) - (bookCount.get(x) ?? 0))
    const main = authors.get(keys[0])!
    for (const k of keys.slice(1)) {
      const other = authors.get(k)!
      canonical.set(k, keys[0])
      main.alt = [...new Set([...main.alt, other.name, ...other.alt])].filter((n) => n !== main.name)
      pop.set(keys[0], (pop.get(keys[0]) ?? 0) + (pop.get(k) ?? 0))
      merged++
    }
  }
  const rowKey = (k: string) => canonical.get(k) ?? k

  const rows = [...authors.values()]
    .filter((a) => !canonical.has(a.k) && bookCount.has(a.k))
    .map((a) => ({
      ol_author_key: a.k,
      wikidata_qid: a.qid,
      name: a.name,
      sort_name: sortName(a.name),
      alt_names: a.alt,
      bio: a.bio,
      photo_url: a.photo ? `https://covers.openlibrary.org/a/id/${a.photo}-M.jpg` : null,
      birth_year: a.born,
      death_year: a.died && a.born && a.died < a.born ? null : a.died,
      popularity: pop.get(a.k) ?? 0,
    }))

  // Links for books with a work key.
  type Link = { book_id: string; key: string; role: Role; ord: number }
  const links: Link[] = []
  let unresolved = 0
  const linkedBooks = new Set<string>()
  for (const w of works) {
    const b = byKey.get(w.k)!
    let ord = 0
    for (const c of w.a) {
      if (!authors.has(c.key)) {
        unresolved++
        continue
      }
      ord++
      links.push({ book_id: b.id, key: rowKey(c.key), role: toRole(c.role, ord), ord })
      linkedBooks.add(b.id)
    }
  }
  // Books without a work key (Google Books, manual adds): exact, unambiguous name match.
  const nameToKey = new Map<string, string | null>()
  for (const r of rows) {
    const n = r.name.toLowerCase()
    nameToKey.set(n, nameToKey.has(n) ? null : r.ol_author_key)
  }
  let byName = 0
  for (const b of books) {
    if (linkedBooks.has(b.id)) continue
    ;(b.authors ?? []).forEach((n, i) => {
      const k = nameToKey.get(n.toLowerCase())
      if (!k) return
      links.push({ book_id: b.id, key: k, role: i === 0 ? 'author' : 'co_author', ord: i + 1 })
      linkedBooks.add(b.id)
      byName++
    })
  }
  // A book can name the same person twice through merged keys: keep the first credit.
  const seen = new Set<string>()
  const uniqueLinks = links.filter((l) => {
    const id = `${l.book_id}|${l.key}|${l.role}`
    return seen.has(id) ? false : (seen.add(id), true)
  })

  const roles = uniqueLinks.reduce<Record<string, number>>(
    (m, l) => ((m[l.role] = (m[l.role] ?? 0) + 1), m),
    {},
  )
  console.log(`books in our table: ${books.length}`)
  console.log(`  with an Open Library work key: ${byKey.size}; found in the works dump: ${works.length}`)
  console.log(`  books that get at least one author: ${linkedBooks.size}`)
  console.log(`  books left with no author link: ${books.length - linkedBooks.size}`)
  console.log(`author keys named by our works: ${bookCount.size}; found in the authors dump: ${authors.size}`)
  console.log(`  credits to keys missing from the authors dump (redirected/deleted): ${unresolved}`)
  console.log(`  keys merged into another author through a shared Wikidata ID: ${merged}`)
  console.log(
    `authors rows: ${rows.length} (with a Wikidata ID: ${rows.filter((r) => r.wikidata_qid).length})`,
  )
  console.log(
    `book_authors rows: ${uniqueLinks.length} (${byName} by exact name match) ${JSON.stringify(roles)}`,
  )
  if (dry) return

  // Write authors, then links using the ids the database assigned.
  const idOf = new Map<string, string>()
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500)
    const { error } = await db
      .from('authors')
      .upsert(chunk, { onConflict: 'ol_author_key', ignoreDuplicates: true })
    if (error) throw error
    const { data, error: e2 } = await db
      .from('authors')
      .select('id, ol_author_key')
      .in(
        'ol_author_key',
        chunk.map((r) => r.ol_author_key),
      )
    if (e2) throw e2
    for (const r of data ?? []) idOf.set(r.ol_author_key!, r.id)
    process.stdout.write(`\rauthors: ${Math.min(i + 500, rows.length)} of ${rows.length}`)
  }
  console.log()
  let written = 0
  for (let i = 0; i < uniqueLinks.length; i += 1000) {
    const chunk = uniqueLinks
      .slice(i, i + 1000)
      .filter((l) => idOf.has(l.key))
      .map((l) => ({ book_id: l.book_id, author_id: idOf.get(l.key)!, role: l.role, ord: l.ord }))
    const { error } = await db
      .from('book_authors')
      .upsert(chunk, { onConflict: 'book_id,author_id,role', ignoreDuplicates: true })
    if (error) throw error
    written += chunk.length
    process.stdout.write(`\rbook_authors: ${written} of ${uniqueLinks.length}`)
  }
  console.log()
}

if (cmd === 'prepare') await prepare()
else if (cmd === 'load') await load()
else console.log('usage: backfill-authors.ts prepare|load --dir <dir> [--dry-run]')
