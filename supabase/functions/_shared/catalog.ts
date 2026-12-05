import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { bookText, embed, toPgVector } from './embed.ts'
import type { CatalogBook } from './openlibrary.ts'

export const BOOK_COLUMNS =
  'id,ol_work_key,title,authors,description,subjects,cover_url,page_count,first_published,isbn13'

/**
 * Upsert books keyed on ol_work_key. Rows that are new get embedded right
 * away so every catalogue book has a vector within the same request.
 */
export async function upsertBooks(db: SupabaseClient, books: CatalogBook[]) {
  if (!books.length) return []
  const keys = books.map((b) => b.ol_work_key)
  const { data: existing } = await db.from('books').select('ol_work_key').in('ol_work_key', keys)
  const known = new Set((existing ?? []).map((r) => r.ol_work_key))

  const fresh = books.filter((b) => !known.has(b.ol_work_key))
  if (fresh.length) {
    const rows = []
    for (const b of fresh) rows.push({ ...b, embedding: toPgVector(await embed(bookText(b))) })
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
