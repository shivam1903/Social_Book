// Backfill embeddings. POST { limit?: number } embeds up to `limit` (default 20)
// books whose embedding is null. Called by scripts/seed-catalog.ts in a loop.
// Requires the service-role key as the bearer token.
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient } from '../_shared/db.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = serviceClient()
  const { limit = 20 } = await req.json().catch(() => ({}))
  const { data: rows, error } = await db
    .from('books')
    .select('id,title,authors,subjects,description')
    .is('embedding', null)
    .limit(Math.min(Number(limit) || 20, 50))
  if (error) return json({ error: error.message }, 500)
  for (const b of rows ?? []) {
    await db
      .from('books')
      .update({ embedding: toPgVector(await embed(bookText(b))) })
      .eq('id', b.id)
  }
  const { count } = await db.from('books').select('id', { count: 'exact', head: true }).is('embedding', null)
  return json({ embedded: rows?.length ?? 0, remaining: count ?? 0 })
})
