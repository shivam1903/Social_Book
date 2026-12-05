import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { bookText, embed, toPgVector } from './embed.ts'
import { dedupeKey, isJunk } from './dedupe.ts'
import type { CatalogBook } from './openlibrary.ts'

export const BOOK_COLUMNS =
  'id,ol_work_key,title,authors,description,subjects,cover_url,page_count,first_published,isbn13,popularity'

/**
 * Upsert books keyed on ol_work_key, returning them in the input order.
 */
export async function upsertBooks(db: SupabaseClient, books: CatalogBook[], maxEmbed = 4) {
  if (!books.length) return []
  const keys = books.map((b) => b.ol_work_key)
  const { data: existing } = await db.from('books').select('ol_work_key').in('ol_work_key', keys)
  const known = new Set((existing ?? []).map((r) => r.ol_work_key))

  // Two records of one book in the same batch: insert the first, resolve the rest to it.
  const firstByKey = new Map<string, string>()
  const alias = new Map<string, string>()
  for (const b of books) {
    const k = dedupeKey(b.title, b.authors)
    if (!k) continue
    const first = firstByKey.get(k)
    if (first && first !== b.ol_work_key && !known.has(b.ol_work_key)) alias.set(b.ol_work_key, first)
    else if (!first) firstByKey.set(k, b.ol_work_key)
  }
  const fresh = books.filter((b) => !known.has(b.ol_work_key) && !alias.has(b.ol_work_key))
  if (fresh.length) {
    // Embedding is CPU-heavy and Edge Functions have a small CPU budget, so only the first few
    // new rows are embedded here; the rest get a vector when opened (book-search bookId) or by
    // `scripts/seed-catalog.ts --embed-only`.
    const rows = []
    for (const [i, b] of fresh.entries())
      rows.push({
        ...b,
        embedding: i < maxEmbed && !isJunk(b.title, b.authors) ? toPgVector(await embed(bookText(b))) : null,
      })
    const { error } = await db
      .from('books')
      .upsert(rows, { onConflict: 'ol_work_key', ignoreDuplicates: true })
    if (error) throw error
  }

  const { data, error } = await db
    .from('books')
    .select(BOOK_COLUMNS + ',dup_of,junk')
    .in('ol_work_key', [...new Set([...keys, ...alias.values()])])
  if (error) throw error
  // Another record of a book we already have resolves to that book; omnibus and
  // adaptation records are left out (see migration 20261205001600_book_duplicates).
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []) as any[]
  const canonIds = [...new Set(rows.filter((r) => r.dup_of).map((r) => r.dup_of as string))]
  const { data: canon } = canonIds.length
    ? await db.from('books').select(BOOK_COLUMNS).in('id', canonIds)
    : { data: [] }
  // deno-lint-ignore no-explicit-any
  const canonById = new Map((canon ?? []).map((c: any) => [c.id, c]))
  const byKey = new Map(
    rows
      .filter((r) => !r.junk)
      .map((r) => {
        const { dup_of, junk: _j, ...book } = r
        return [r.ol_work_key, dup_of ? (canonById.get(dup_of) ?? book) : book]
      }),
  )
  const seen = new Set<string>()
  return keys.map((k) => byKey.get(alias.get(k) ?? k)).filter((b) => b && !seen.has(b.id) && seen.add(b.id))
}
