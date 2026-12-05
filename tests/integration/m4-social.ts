import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
const c = await createTestUser('c')
try {
  for (const [u, n] of [
    [a, 'a'],
    [b, 'b'],
    [c, 'c'],
  ] as const) {
    await admin
      .from('profiles')
      .update({ username: `it_${n}_${Date.now() % 1e7}` })
      .eq('id', u.id)
  }
  const { data: book } = await admin.from('books').select('id').limit(1).single()

  const f = await a.client.from('follows').insert({ follower_id: a.id, followee_id: b.id })
  check('A follows B', !f.error, f.error?.message)
  const fake = await c.client.from('follows').insert({ follower_id: b.id, followee_id: c.id })
  check('C cannot make B follow someone', Boolean(fake.error))

  const log = await b.client.rpc('log_reading', { p_book: book!.id, p_pages: 12, p_note: 'b log' })
  check('B logs reading', !log.error, log.error?.message)

  const feedA = await a.client.rpc('feed_for', { p_limit: 20 })
  const top = feedA.data?.[0]
  check(
    "B's log is at the top of A's feed",
    top?.kind === 'log' && top?.author?.id === b.id && top?.log?.pages === 12,
  )
  check('feed includes book title', Boolean(top?.book?.title))

  const feedC = await c.client.rpc('feed_for', { p_limit: 20, p_author: b.id })
  check("C (not following) gets none of B's posts via feed", (feedC.data ?? []).length === 0)
  const rawC = await c.client.from('posts').select('id').eq('user_id', b.id)
  check("C cannot select B's posts directly", (rawC.data ?? []).length === 0)
  const logC = await c.client.from('reading_logs').select('id').eq('user_id', b.id)
  check("C cannot read B's logs", (logC.data ?? []).length === 0)

  const k = await a.client.from('kudos').insert({ post_id: top.id, user_id: a.id })
  check('A gives kudos', !k.error, k.error?.message)
  const kc = await c.client.from('kudos').insert({ post_id: top.id, user_id: c.id })
  check('C cannot kudos a post they cannot see', Boolean(kc.error))
  const cm = await a.client.from('comments').insert({ post_id: top.id, user_id: a.id, body: 'nice!' })
  check('A comments', !cm.error, cm.error?.message)

  const again = await a.client.rpc('feed_for', { p_limit: 20 })
  check(
    'counts update',
    again.data?.[0]?.kudos_count === 1 &&
      again.data?.[0]?.comment_count === 1 &&
      again.data?.[0]?.i_kudoed === true,
  )

  const prof = await c.client.from('public_profiles').select('username,display_name').eq('id', b.id).single()
  check('anyone signed in can see public profile', Boolean(prof.data?.username))
  const hidden = await c.client.from('public_profiles').select('*').eq('id', b.id).single()
  check(
    'public profile hides taste data',
    hidden.data && !('genres' in hidden.data) && !('taste_vector' in hidden.data),
  )

  const stats = await c.client.rpc('profile_stats', { p_user: b.id })
  check(
    'profile stats',
    stats.data?.[0]?.pages_this_month === 12 && stats.data?.[0]?.followers === 1,
    JSON.stringify(stats.data),
  )

  // Pagination: before the newest post returns older ones only.
  const page2 = await a.client.rpc('feed_for', { p_limit: 20, p_before: top.created_at })
  check('pagination excludes newer posts', !(page2.data ?? []).some((p: { id: string }) => p.id === top.id))
} finally {
  await deleteTestUsers([a, b, c])
  done()
}
