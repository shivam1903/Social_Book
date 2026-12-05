// Backfill embeddings. POST { limit?: number, offset?: number } embeds up to `limit` (default 20; about 10 fit the CPU budget)
// books whose embedding is null, most-read first (duplicate and junk rows are skipped). Called by scripts/seed-catalog.ts in a loop.
// Requires the service-role key as the bearer token.
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient } from '../_shared/db.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = serviceClient()
  const { limit = 20, offset = 0 } = await req.json().catch(() => ({}))
  const n = Math.min(Number(limit) || 20, 50)
  const from = Math.max(Number(offset) || 0, 0)
  const { data: rows, error } = await db
    .from('books')
    .select('id,title,authors,subjects,description')
    .is('embedding', null)
    .is('dup_of', null)
    .eq('junk', false)
    .order('popularity', { ascending: false })
    .range(from, from + n - 1)
  if (error) return json({ error: error.message }, 500)
  for (const b of rows ?? []) {
    await db
      .from('books')
      .update({ embedding: toPgVector(await embed(bookText(b))) })
      .eq('id', b.id)
  }
  const { count } = await db
    .from('books')
    .select('id', { count: 'exact', head: true })
    .is('embedding', null)
    .is('dup_of', null)
    .eq('junk', false)
  // null when the count itself fails, so callers don't mistake a timeout for "all done".
  return json({ embedded: rows?.length ?? 0, remaining: count ?? null })
})
