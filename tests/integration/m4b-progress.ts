// Friends' progress: feed and friend shelf carry what's needed for "62% into", and followers
// hear when someone crosses halfway or finishes (once per book, respecting shelf visibility).
import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('pa')
const b = await createTestUser('pb')
const c = await createTestUser('pc')
try {
  // Readers show up in notifications once they have a username (public_profiles).
  for (const u of [a, b, c])
    await admin
      .from('profiles')
      .update({ username: `t_${u.id.slice(0, 8)}` })
      .eq('id', u.id)
  await b.client.from('follows').insert({ follower_id: b.id, followee_id: a.id })
  const { data: books } = await admin.from('books').select('id,page_count').gt('page_count', 100).limit(2)
  const [book, secret] = books!
  const half = Math.ceil(book.page_count / 2)

  await a.client.rpc('log_reading', { p_book: book.id, p_end_page: 10 })
  const feed = await b.client.rpc('feed_for', { p_limit: 5 })
  check(
    'feed book carries page_count',
    feed.data?.[0]?.book?.page_count === book.page_count,
    JSON.stringify(feed.error),
  )

  await a.client.rpc('log_reading', { p_book: book.id, p_end_page: half + 1 })
  const shelf = await b.client.rpc('friend_shelf', { p_user: a.id })
  check(
    'friend_shelf shows the bookmark',
    shelf.data?.[0]?.current_page === half + 1,
    JSON.stringify(shelf.error),
  )

  const notes = async (u: typeof b) => (await u.client.rpc('progress_notifications')).data ?? []
  let n = await notes(b)
  check('follower hears about halfway', n.length === 1 && n[0].kind === 'half', JSON.stringify(n))
  check('non-follower hears nothing', (await notes(c)).length === 0)

  // Back below half and over again: still one note.
  await a.client.rpc('set_bookmark', { p_book: book.id, p_page: 5 })
  await a.client.rpc('log_reading', { p_book: book.id, p_end_page: half + 3 })
  n = await notes(b)
  check('no duplicate halfway note', n.filter((x: { kind: string }) => x.kind === 'half').length === 1)

  await a.client.from('user_books').update({ status: 'read' }).eq('user_id', a.id).eq('book_id', book.id)
  n = await notes(b)
  check(
    'follower hears about the finish',
    n.some((x: { kind: string }) => x.kind === 'finished'),
  )

  // A private book stays quiet.
  await a.client.rpc('log_reading', { p_book: secret.id, p_end_page: 2 })
  await a.client
    .from('user_books')
    .update({ visibility: 'private' })
    .eq('user_id', a.id)
    .eq('book_id', secret.id)
  await a.client.rpc('log_reading', { p_book: secret.id, p_end_page: secret.page_count })
  n = await notes(b)
  check(
    'private book milestones stay hidden',
    !n.some((x: { book: { id: string } }) => x.book.id === secret.id),
  )
  const hidden = await b.client.rpc('friend_shelf', { p_user: a.id })
  check(
    'private book not on friend shelf',
    !(hidden.data ?? []).some((r: { book_id: string }) => r.book_id === secret.id),
  )
} finally {
  await deleteTestUsers([a, b, c])
  done()
}
