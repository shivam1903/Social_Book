// GET-style POST {} -> { trending: Book[], fresh: Book[] } for the feed's Discover section.
// Lists come from Open Library and are cached in discover_lists for 12 hours, so most calls
// are one cheap read. If Open Library is down, the last cached list (or nothing) comes back.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient } from '../_shared/db.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'
import { newReleasesOpenLibrary, trendingOpenLibrary, type CatalogBook } from '../_shared/openlibrary.ts'

const MAX_AGE_MS = 12 * 60 * 60 * 1000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = serviceClient()
  const [trending, fresh] = await Promise.all([
    list(db, 'trending', () => trendingOpenLibrary(16)),
    list(db, 'new', () => newReleasesOpenLibrary(16)),
  ])
  // Books added in bulk (search, photos, series) skip embedding to stay fast. Feed visits
  // fill in a few at a time after the response is sent.
  EdgeRuntime.waitUntil(embedSome(db, 3))
  return json({ trending, fresh })
})

async function embedSome(db: SupabaseClient, n: number) {
  const { data } = await db
    .from('books')
    .select('id,title,authors,subjects,description')
    .is('embedding', null)
    .limit(n)
  for (const b of data ?? [])
    await db
      .from('books')
      .update({ embedding: toPgVector(await embed(bookText(b))) })
      .eq('id', b.id)
}

async function list(db: SupabaseClient, key: string, load: () => Promise<CatalogBook[]>) {
  const { data: cached } = await db.from('discover_lists').select('*').eq('key', key).maybeSingle()
  let ids: string[] = cached?.book_ids ?? []
  const stale = !cached || Date.now() - new Date(cached.fetched_at).getTime() > MAX_AGE_MS
  if (stale) {
    try {
      // Embedding waits until someone opens or shelves the book (CPU budget).
      const books = await upsertBooks(db, await load(), 0)
      // deno-lint-ignore no-explicit-any
      ids = books.map((b: any) => b.id)
      await db.from('discover_lists').upsert({ key, book_ids: ids, fetched_at: new Date().toISOString() })
    } catch (err) {
      console.warn(`discover ${key} refresh failed`, err)
    }
  }
  if (!ids.length) return []
  const { data } = await db.from('books').select(BOOK_COLUMNS).in('id', ids)
  const byId = new Map((data ?? []).map((b) => [b.id, b]))
  return ids.map((id) => byId.get(id)).filter(Boolean)
}
