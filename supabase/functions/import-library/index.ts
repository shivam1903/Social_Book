// POST {items: [{i, title, author, isbn13}]} (at most 25) -> {results: [{i, book_id, state}]}.
// Finds each book from a Goodreads or StoryGraph export in our catalogue, or on Open Library
// and then Google Books, adding it to the catalogue. Only titles, authors and ISBNs come in:
// ratings, dates and reviews stay in the browser and go straight to the reader's own shelf.
// state: 'found' | 'missing' (no good match anywhere) | 'later' (out of time: send it again).
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { upsertBooks } from '../_shared/catalog.ts'
import { dedupeKey } from '../_shared/dedupe.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'
import { googleBooksSearch, searchByTitleAuthor, type CatalogBook } from '../_shared/openlibrary.ts'

type Item = { i: number; title: string; author: string; isbn13: string | null }
type Result = { i: number; book_id: string | null; state: 'found' | 'missing' | 'later' }

const BUDGET_MS = 40_000
const MAX_EMBED = 8

/** "The Hunger Games (The Hunger Games, #1)" -> "The Hunger Games". */
export function searchTitle(title: string): string {
  return title.replace(/\s*\([^)]*#[^)]*\)\s*$/, '').trim()
}

/** Same author surname, and one title is the other or starts it (subtitles differ). */
function sameBook(c: CatalogBook, key: string): boolean {
  const k = dedupeKey(c.title, c.authors)
  if (!k || c.foreign_only) return false
  const [t, s] = key.split('|')
  const [ct, cs] = k.split('|')
  return s === cs && (t === ct || ct.startsWith(`${t} `) || t.startsWith(`${ct} `))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const started = Date.now()
  const { data: auth } = await userClient(req).auth.getUser()
  if (!auth.user) return json({ error: 'Your session ended. Sign in again to keep reading.' }, 401)
  const body = await req.json().catch(() => ({}))
  const items = ((body.items ?? []) as Item[])
    .slice(0, 25)
    .map((it) => ({
      i: Number(it.i),
      title: searchTitle(String(it.title ?? '').slice(0, 300)),
      author: String(it.author ?? '').slice(0, 200),
      isbn13: /^\d{13}$/.test(String(it.isbn13 ?? '')) ? String(it.isbn13) : null,
    }))
    .filter((it) => it.title)
  const db = serviceClient()
  try {
    const keyOf = new Map(items.map((it) => [it.i, dedupeKey(it.title, [it.author])]))
    const keys = [...new Set([...keyOf.values()].filter((k): k is string => Boolean(k)))]
    const isbns = items.map((it) => it.isbn13).filter((x): x is string => Boolean(x))

    // 1. Our catalogue: same normalised title and author surname, or the same ISBN.
    const [byKey, byIsbn] = await Promise.all([
      keys.length
        ? db
            .from('books')
            .select('id,dedupe_key,popularity')
            .in('dedupe_key', keys)
            .is('dup_of', null)
            .eq('junk', false)
        : { data: [] },
      isbns.length
        ? db.from('books').select('id,isbn13,dup_of').in('isbn13', isbns).eq('junk', false)
        : { data: [] },
    ])
    const local = new Map<string, { id: string; popularity: number }>()
    for (const b of byKey.data ?? []) {
      const have = local.get(b.dedupe_key)
      if (!have || (b.popularity ?? 0) > have.popularity)
        local.set(b.dedupe_key, { id: b.id, popularity: b.popularity ?? 0 })
    }
    const isbnId = new Map((byIsbn.data ?? []).map((b) => [b.isbn13 as string, (b.dup_of ?? b.id) as string]))

    const results: Result[] = []
    for (const it of items) {
      const key = keyOf.get(it.i)
      const hit = (it.isbn13 && isbnId.get(it.isbn13)) || (key && local.get(key)?.id)
      if (hit) {
        results.push({ i: it.i, book_id: hit, state: 'found' })
        continue
      }
      if (!key || Date.now() - started > BUDGET_MS) {
        results.push({ i: it.i, book_id: null, state: key ? 'later' : 'missing' })
        continue
      }
      // 2. Open Library, then Google Books.
      let pick = (await searchByTitleAuthor(it.title, it.author || undefined, 5).catch(() => [])).find((c) =>
        sameBook(c, key),
      )
      if (!pick)
        pick = (await googleBooksSearch(it.title, it.author || undefined, 5).catch(() => [])).find((c) =>
          sameBook(c, key),
        )
      const row = pick ? (await upsertBooks(db, [pick], 0))[0] : null
      if (row) local.set(key, { id: row.id, popularity: 0 })
      results.push({ i: it.i, book_id: row?.id ?? null, state: row ? 'found' : 'missing' })
    }

    // 3. Embed found books that have no vector yet, so they shape For you.
    const ids = [...new Set(results.map((r) => r.book_id).filter((x): x is string => Boolean(x)))]
    if (ids.length) {
      const { data: bare } = await db
        .from('books')
        .select('id,title,authors,subjects,description')
        .in('id', ids)
        .is('embedding', null)
        .limit(MAX_EMBED)
      for (const b of bare ?? []) {
        if (Date.now() - started > BUDGET_MS + 10_000) break
        await db
          .from('books')
          .update({ embedding: toPgVector(await embed(bookText(b))) })
          .eq('id', b.id)
      }
    }
    return json({ results })
  } catch (err) {
    console.error(err)
    return json({ error: 'Our librarian dropped a stack of cards. Try the import again.' }, 500)
  }
})
