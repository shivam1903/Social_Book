// Fill missing book vectors on this machine with the same gte-small model the Edge Functions
// use (the vectors match: cosine 1.0). Much faster than the embed-book function, whose CPU
// budget only fits about 10 books a call. Most-read books first; duplicate and junk rows skipped.
//
//   node --env-file=.env.local scripts/embed-local.ts [--batch 64] [--max 100000]
import { pipeline } from '@huggingface/transformers'
import { createClient } from '@supabase/supabase-js'
import { bookText } from '../supabase/functions/_shared/embed-text.ts'

const args = process.argv.slice(2)
const flag = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`)
  return Number(i >= 0 ? args[i + 1] : fallback)
}
const batchSize = flag('batch', '64')
const max = flag('max', '1000000')

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})
const extract = await pipeline('feature-extraction', 'Supabase/gte-small', { dtype: 'fp32' })

const t0 = Date.now()
let done = 0
while (done < max) {
  const { data: rows, error } = await db
    .from('books')
    .select('id,title,authors,subjects,description')
    .is('embedding', null)
    .is('dup_of', null)
    .eq('junk', false)
    .order('popularity', { ascending: false })
    .limit(batchSize)
  if (error) throw error
  if (!rows?.length) break
  const out = await extract(rows.map(bookText), { pooling: 'mean', normalize: true })
  const vecs = out.tolist() as number[][]
  const payload = rows.map((r, i) => ({ id: r.id, embedding: `[${vecs[i].join(',')}]` }))
  for (let attempt = 1; ; attempt++) {
    const { error: e } = await db.rpc('set_book_embeddings', { p_rows: payload })
    if (!e) break
    if (attempt >= 4) throw e
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
  done += rows.length
  const rate = done / ((Date.now() - t0) / 1000)
  process.stdout.write(`\rembedded ${done} (${rate.toFixed(1)}/s)   `)
}
console.log(`\ndone: ${done} books embedded`)
