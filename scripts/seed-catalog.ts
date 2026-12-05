// Seed the shared catalogue with ~100 popular works for each of 20 genres
// from Open Library, then embed them through the embed-book Edge Function.
// Run: node --env-file=.env.local scripts/seed-catalog.ts [perGenre]
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL!
const secret = process.env.SUPABASE_SECRET_KEY!
const UA = 'SocialBook/0.1 (+https://github.com/shivam1903/Social_Book)'
const perGenre = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 120)
const db = createClient(url, secret, { auth: { persistSession: false } })

// App genre label -> Open Library subject slug
const GENRES: Record<string, string> = {
  Fantasy: 'fantasy',
  'Science fiction': 'science_fiction',
  Mystery: 'mystery_and_detective_stories',
  Thriller: 'thrillers',
  Romance: 'romance',
  'Historical fiction': 'historical_fiction',
  'Literary fiction': 'literary_fiction',
  Horror: 'horror',
  'Young adult': 'young_adult_fiction',
  Classics: 'classic_literature',
  Biography: 'biography',
  Memoir: 'autobiography',
  History: 'history',
  Science: 'popular_science',
  'Self-help': 'self-help',
  Business: 'business',
  Philosophy: 'philosophy',
  Poetry: 'poetry',
  'Graphic novels': 'graphic_novels',
  Humor: 'humor',
}

type Work = {
  key: string
  title: string
  authors?: { name: string }[]
  cover_id?: number
  subject?: string[]
  first_publish_year?: number
  edition_count?: number
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function fetchSubject(slug: string): Promise<Work[]> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`https://openlibrary.org/subjects/${slug}.json?limit=${perGenre}`, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(30_000),
      })
      if (res.ok) return ((await res.json()) as { works: Work[] }).works
      console.warn(`  ${slug}: HTTP ${res.status}, retrying`)
    } catch (e) {
      console.warn(`  ${slug}: ${(e as Error).message}, retrying`)
    }
    await sleep(2000 * attempt)
  }
  return []
}

const embedOnly = process.argv.includes('--embed-only')
const rows = new Map<string, Record<string, unknown>>()
for (const [genre, slug] of embedOnly ? [] : Object.entries(GENRES)) {
  const works = await fetchSubject(slug)
  for (const w of works) {
    const prev = rows.get(w.key)
    const subjects = new Set<string>([
      ...((prev?.subjects as string[]) ?? []),
      genre,
      ...(w.subject ?? []).slice(0, 20),
    ])
    rows.set(w.key, {
      ol_work_key: w.key,
      title: w.title,
      authors: (w.authors ?? []).map((a) => a.name).slice(0, 4),
      subjects: [...subjects].slice(0, 30),
      cover_url: w.cover_id ? `https://covers.openlibrary.org/b/id/${w.cover_id}-M.jpg` : null,
      first_published: w.first_publish_year ?? null,
      popularity: w.edition_count ?? 0,
    })
  }
  console.log(`${genre.padEnd(20)} ${works.length} works (total unique ${rows.size})`)
  await sleep(1000)
}

const all = [...rows.values()]
for (let i = 0; i < all.length; i += 200) {
  const { error } = await db.from('books').upsert(all.slice(i, i + 200), {
    onConflict: 'ol_work_key',
    ignoreDuplicates: true,
  })
  if (error) throw error
}
console.log(`Upserted ${all.length} books. Embedding…`)

for (;;) {
  let res: Response
  try {
    res = await fetch(`${url}/functions/v1/embed-book`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, apikey: secret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 25 }),
      signal: AbortSignal.timeout(120_000),
    })
  } catch (e) {
    console.warn(`\n  embed-book: ${(e as Error).message}, retrying`)
    await sleep(3000)
    continue
  }
  if (!res.ok) {
    console.warn(`embed-book HTTP ${res.status}: ${await res.text()}`)
    await sleep(3000)
    continue
  }
  const { embedded, remaining } = (await res.json()) as { embedded: number; remaining: number | null }
  process.stdout.write(`\r  embedded ${embedded}, remaining ${remaining}     `)
  if (remaining === 0 || !embedded) break
}
console.log('\nDone.')
