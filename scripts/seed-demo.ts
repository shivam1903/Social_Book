// Creates 3 demo readers who follow each other, with shelves, logs, a quote
// and kudos, so a new account has people to follow and a feed to look at.
// Idempotent: re-running skips users that already exist.
// Run: node --env-file=.env.local scripts/seed-demo.ts
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL!
const secret = process.env.SUPABASE_SECRET_KEY!
const db = createClient(url, secret, { auth: { persistSession: false } })

const DEMO = [
  {
    username: 'priya_reads',
    display_name: 'Priya',
    genres: ['Fantasy', 'Romance', 'Young adult'],
    moods: ['Cozy', 'Hopeful'],
    q: 'fantasy',
  },
  {
    username: 'arjun_pages',
    display_name: 'Arjun',
    genres: ['Thriller', 'Science fiction', 'Science'],
    moods: ['Fast-paced', 'Mind-bending'],
    q: 'science fiction',
  },
  {
    username: 'meera_lit',
    display_name: 'Meera',
    genres: ['Literary fiction', 'Classics', 'Poetry'],
    moods: ['Literary', 'Reflective'],
    q: 'classic',
  },
]

async function ensureUser(d: (typeof DEMO)[number]): Promise<string> {
  const { data: existing } = await db.from('profiles').select('id').eq('username', d.username).maybeSingle()
  if (existing) return existing.id
  const { data, error } = await db.auth.admin.createUser({
    email: `${d.username}@demo.socialbook.invalid`,
    password: crypto.randomUUID(),
    email_confirm: true,
    user_metadata: { full_name: d.display_name, demo: true },
  })
  if (error) throw error
  await db
    .from('profiles')
    .update({
      username: d.username,
      display_name: d.display_name,
      genres: d.genres,
      moods: d.moods,
      onboarded: true,
      time_zone: 'Asia/Kolkata',
    })
    .eq('id', data.user.id)
  return data.user.id
}

const ids: string[] = []
for (const d of DEMO) ids.push(await ensureUser(d))

for (const a of ids)
  for (const b of ids) if (a !== b) await db.from('follows').upsert({ follower_id: a, followee_id: b })

const today = new Date()
const day = (n: number) => new Date(today.getTime() - n * 86_400_000).toISOString().slice(0, 10)

const taken = new Set<string>()
for (const [i, d] of DEMO.entries()) {
  const uid = ids[i]
  const { count } = await db.from('posts').select('id', { count: 'exact', head: true }).eq('user_id', uid)
  if (count) continue
  const { data: books } = await db
    .from('books')
    .select('id,title')
    .contains('subjects', [d.genres[0]])
    .not('cover_url', 'is', null)
    .order('popularity', { ascending: false })
    .limit(20)
  const pool = books!.filter((b) => !taken.has(b.id)).slice(0, 6)
  pool.forEach((b) => taken.add(b.id))
  const [reading, ...rest] = pool
  await db.from('user_books').upsert([
    { user_id: uid, book_id: reading.id, status: 'reading', source: 'self', visibility: 'public' },
    ...rest.slice(0, 3).map((b, k) => ({
      user_id: uid,
      book_id: b.id,
      status: 'read',
      rating: 5 - (k % 2),
      source: 'self',
      visibility: 'public',
      finished_at: new Date().toISOString(),
    })),
    ...rest
      .slice(3)
      .map((b) => ({ user_id: uid, book_id: b.id, status: 'want', source: 'self', visibility: 'public' })),
  ])
  for (const n of [3, 2, 1]) {
    const { data: log } = await db
      .from('reading_logs')
      .insert({
        user_id: uid,
        book_id: reading.id,
        log_date: day(n),
        pages: 15 + n * 7 + i * 3,
        note: n === 1 ? `Can't put ${reading.title} down.` : null,
      })
      .select('id,created_at')
      .single()
    await db.from('posts').insert({
      user_id: uid,
      kind: 'log',
      book_id: reading.id,
      log_id: log!.id,
      created_at: new Date(today.getTime() - n * 86_400_000 + i * 600_000).toISOString(),
    })
  }
  await db.from('posts').insert({
    user_id: uid,
    kind: 'finished',
    book_id: rest[0].id,
    created_at: new Date(today.getTime() - 4 * 86_400_000).toISOString(),
  })
  const { data: q } = await db
    .from('quotes')
    .insert({
      user_id: uid,
      book_id: reading.id,
      text: 'A line I keep coming back to, saved for later.',
      page: 42 + i,
    })
    .select('id')
    .single()
  await db.from('posts').insert({
    user_id: uid,
    kind: 'quote',
    book_id: reading.id,
    quote_id: q!.id,
    created_at: new Date(today.getTime() - 3_600_000 * (i + 1)).toISOString(),
  })
  await db.rpc('refresh_streak', { p_user: uid })
  console.log(`${d.username}: reading "${reading.title}"`)
}

// A little kudos between them.
const { data: posts } = await db.from('posts').select('id,user_id').in('user_id', ids).limit(30)
for (const p of posts ?? [])
  for (const u of ids)
    if (u !== p.user_id && Math.random() < 0.5) await db.from('kudos').upsert({ post_id: p.id, user_id: u })
console.log('Demo readers ready:', DEMO.map((d) => '@' + d.username).join(', '))
