import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { bookText, embed, toPgVector } from './embed.ts'
import type { CatalogBook } from './openlibrary.ts'

export const BOOK_COLUMNS =
  'id,ol_work_key,title,authors,description,subjects,cover_url,page_count,first_published,isbn13'

/**
 * Upsert books keyed on ol_work_key, returning them in the input order.
 */
export async function upsertBooks(db: SupabaseClient, books: CatalogBook[], maxEmbed = 4) {
  if (!books.length) return []
  const keys = books.map((b) => b.ol_work_key)
  const { data: existing } = await db.from('books').select('ol_work_key').in('ol_work_key', keys)
  const known = new Set((existing ?? []).map((r) => r.ol_work_key))

  const fresh = books.filter((b) => !known.has(b.ol_work_key))
  if (fresh.length) {
    // Embedding is CPU-heavy and Edge Functions have a small CPU budget, so only the first few
    // new rows are embedded here; the rest get a vector when opened (book-search bookId) or by
    // `scripts/seed-catalog.ts --embed-only`.
    const rows = []
    for (const [i, b] of fresh.entries())
      rows.push({ ...b, embedding: i < maxEmbed ? toPgVector(await embed(bookText(b))) : null })
    const { error } = await db
      .from('books')
      .upsert(rows, { onConflict: 'ol_work_key', ignoreDuplicates: true })
    if (error) throw error
  }

  const { data, error } = await db.from('books').select(BOOK_COLUMNS).in('ol_work_key', keys)
  if (error) throw error
  const byKey = new Map(data!.map((r) => [r.ol_work_key, r]))
  return keys.map((k) => byKey.get(k)).filter(Boolean)
}
