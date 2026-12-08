// POST { q } -> search Open Library, cache results in books, return them.
// POST { bookId } -> fetch description/subjects for one book, re-embed, return it.
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient } from '../_shared/db.ts'
import { logMiss } from '../_shared/misses.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'
import {
  fetchWork,
  googleBooksFill,
  isAuthorMatch,
  searchByAuthor,
  searchOpenLibrary,
} from '../_shared/openlibrary.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const body = await req.json()
    const db = serviceClient()

    if (body.bookId) {
      const { data: book, error } = await db.from('books').select('*').eq('id', body.bookId).single()
      if (error) return json({ error: 'not found' }, 404)
      if (book.details_fetched_at) return json({ book: pick(book) })

      // Google Books records (gb:...) have no Open Library work to read.
      const work = book.ol_work_key.startsWith('/works/')
        ? await fetchWork(book.ol_work_key)
        : { description: null, subjects: [] }
      let description = work.description
      let cover_url = book.cover_url
      let google_volume_id = book.google_volume_id
      if (!description || !cover_url) {
        const g = await googleBooksFill(book.title, book.authors[0])
        if (g) {
          description ||= g.description
          cover_url ||= g.cover_url
          google_volume_id ||= g.google_volume_id
        }
      }
      const subjects = book.subjects.length ? book.subjects : work.subjects
      const patch = {
        description,
        cover_url,
        google_volume_id,
        subjects,
        details_fetched_at: new Date().toISOString(),
        embedding: toPgVector(await embed(bookText({ ...book, description, subjects }))),
      }
      const { data: updated } = await db
        .from('books')
        .update(patch)
        .eq('id', book.id)
        .select(BOOK_COLUMNS)
        .single()
      return json({ book: updated })
    }

    const q = String(body.q ?? '').trim()
    if (q.length < 2) return json({ books: [] })
    // Open Library is often slow or briefly down. The app already shows our own catalogue,
    // so a failure here is not an error for the user: say so and return nothing extra.
    let results
    try {
      results = await searchOpenLibrary(q, 12)
    } catch (err) {
      console.warn('open library unavailable', err)
      if (q.length >= 3) await logMiss(db, 'book', q, null, 'unavailable')
      return json({ books: [], unavailable: true })
    }
    // A search that is an author's name ("Jeffrey Archer") gets the author's other books too,
    // not just the dozen best matches.
    if (results.filter((r) => isAuthorMatch(q, r.authors)).length >= 3) {
      try {
        const more = await searchByAuthor(q, 80)
        const seen = new Set(results.map((r) => r.ol_work_key))
        results = [...results, ...more.filter((r) => isAuthorMatch(q, r.authors) && !seen.has(r.ol_work_key))]
      } catch (err) {
        console.warn('author search failed', err)
      }
    }
    const books = await upsertBooks(db, results)
    // Nothing anywhere (our own catalogue was searched in the app first): keep the text to retry.
    if (!books.length && q.length >= 3) await logMiss(db, 'book', q, null, 'no_results')
    return json({ books })
  } catch (err) {
    console.error(err)
    return json({ error: err instanceof Error ? err.message : 'failed' }, 500)
  }
})

// deno-lint-ignore no-explicit-any
function pick(b: any) {
  const { embedding: _e, ...rest } = b
  return rest
}
