// Give every Open Library book in the catalogue its English title (see
// supabase/functions/_shared/english.ts): looks up each work's best English edition, 100 works per
// request, renames works whose title is in another language (keeping original_title) and hides
// works that have no English edition (foreign_only). Renamed books lose their vector so
// scripts/embed-local.ts can redo it; afterwards run recompute_book_dups() to merge new duplicates.
//
//   node --env-file=.env.local scripts/english-titles.ts [--dry-run] [--max 1000]
import { createClient } from '@supabase/supabase-js'
import { englishTitle, type EditionDoc } from '../supabase/functions/_shared/english.ts'

const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const maxArg = args.indexOf('--max')
const max = maxArg >= 0 ? Number(args[maxArg + 1]) : Infinity
const UA = process.env.OPENLIBRARY_USER_AGENT ?? 'SocialBook/0.1 (catalogue script)'

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})

async function retry<T>(fn: () => Promise<T>, tries = 8): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      if (attempt >= tries) throw e
      console.warn(`\n${(e as Error).message ?? e}; retrying`)
      await new Promise((r) => setTimeout(r, Math.min(3000 * attempt, 60_000)))
    }
  }
}

async function editions(keys: string[]): Promise<Map<string, EditionDoc>> {
  const q = `key:(${keys.map((k) => `"${k}"`).join(' OR ')})`
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,editions,editions.title,editions.language&lang=en&limit=${keys.length}`
  const body = await retry(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`Open Library ${res.status}`)
    return (await res.json()) as { docs: { key: string; editions?: { docs?: EditionDoc[] } }[] }
  })
  return new Map(body.docs.flatMap((d) => (d.editions?.docs?.[0] ? [[d.key, d.editions.docs[0]]] : [])))
}

type Row = { id: string; ol_work_key: string; title: string }
let after = '00000000-0000-0000-0000-000000000000'
let seen = 0
let renamed = 0
let hidden = 0
const examples: string[] = []
while (seen < max) {
  const rows = await retry(async () => {
    const { data, error } = await db
      .from('books')
      .select('id,ol_work_key,title')
      .is('dup_of', null)
      .eq('junk', false)
      .is('original_title', null)
      .like('ol_work_key', '/works/%')
      .gt('id', after)
      .order('id')
      .limit(100)
    if (error) throw error
    return data as Row[]
  })
  if (!rows.length) break
  after = rows[rows.length - 1].id
  seen += rows.length
  const eds = await editions(rows.map((r) => r.ol_work_key))
  for (const r of rows) {
    const en = englishTitle(r.title, eds.get(r.ol_work_key))
    if (!en.original_title && !en.foreign_only) continue
    if (en.original_title) {
      renamed++
      if (examples.length < 25) examples.push(`${r.title} -> ${en.title}`)
    } else {
      hidden++
      if (examples.length < 25) examples.push(`${r.title} (hidden: no English edition)`)
    }
    if (dry) continue
    await retry(async () => {
      const { error } = await db
        .from('books')
        .update(
          en.original_title
            ? { title: en.title, original_title: en.original_title, embedding: null }
            : { foreign_only: true },
        )
        .eq('id', r.id)
      if (error) throw error
    })
  }
  process.stdout.write(`\r${seen} checked, ${renamed} renamed, ${hidden} hidden   `)
}
console.log(`\n${dry ? '[dry run] ' : ''}${seen} checked, ${renamed} renamed, ${hidden} hidden`)
for (const e of examples) console.log('  ' + e)
