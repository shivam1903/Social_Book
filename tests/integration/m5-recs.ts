import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
const c = await createTestUser('c')
try {
  const { data: books } = await admin.from('books').select('id').limit(3)
  const [x, y, z] = books!.map((r) => r.id)
  await admin.from('follows').insert([
    { follower_id: a.id, followee_id: b.id },
    { follower_id: b.id, followee_id: a.id },
    { follower_id: a.id, followee_id: c.id }, // one-way only
  ])

  const r1 = await a.client
    .from('friend_recs')
    .insert({ from_user: a.id, to_user: b.id, book_id: x, note: 'you will love it' })
  check('A recommends to mutual B', !r1.error, r1.error?.message)
  const { data: shelf } = await admin
    .from('user_books')
    .select('status,source')
    .eq('user_id', b.id)
    .eq('book_id', x)
    .single()
  check(
    "book lands on B's Want to read, source friend",
    shelf?.status === 'want' && shelf?.source === 'friend',
  )

  const { count: unseen } = await b.client
    .from('friend_recs')
    .select('id', { count: 'exact', head: true })
    .eq('to_user', b.id)
    .is('seen_at', null)
  check('B has an unread rec', unseen === 1)

  const r3 = await a.client.from('friend_recs').insert({ from_user: a.id, to_user: c.id, book_id: x })
  check('cannot recommend to a non-mutual', Boolean(r3.error))

  // B already has y as Reading: no duplicate, rec still recorded with status reading.
  await admin.from('user_books').insert({ user_id: b.id, book_id: y, status: 'reading', source: 'self' })
  const r4 = await a.client
    .from('friend_recs')
    .insert({ from_user: a.id, to_user: b.id, book_id: y })
    .select('id')
    .single()
  check('rec for a book B already has is recorded', !r4.error)
  const { data: ub } = await admin
    .from('user_books')
    .select('status,source')
    .eq('user_id', b.id)
    .eq('book_id', y)
  check(
    'existing shelf entry untouched',
    ub?.length === 1 && ub[0].status === 'reading' && ub[0].source === 'self',
  )
  const { data: rec4 } = await a.client.from('friend_recs').select('status').eq('id', r4.data!.id).single()
  check('rec status starts at reading', rec4?.status === 'reading')

  // B starts then finishes x: A's sent recs update.
  await b.client.from('user_books').update({ status: 'reading' }).eq('user_id', b.id).eq('book_id', x)
  let { data: sent } = await a.client
    .from('friend_recs')
    .select('status')
    .eq('from_user', a.id)
    .eq('book_id', x)
    .single()
  check('sender sees reading', sent?.status === 'reading')
  await b.client.from('user_books').update({ status: 'read' }).eq('user_id', b.id).eq('book_id', x)
  ;({ data: sent } = await a.client
    .from('friend_recs')
    .select('status')
    .eq('from_user', a.id)
    .eq('book_id', x)
    .single())
  check('sender sees read', sent?.status === 'read')

  const peek = await c.client.from('friend_recs').select('id')
  check('third party cannot read recs', (peek.data ?? []).length === 0)
  const tamper = await a.client.from('friend_recs').update({ status: 'read' }).eq('book_id', z).select()
  check('sender cannot change rec status', (tamper.data ?? []).length === 0)
} finally {
  await deleteTestUsers([a, b, c])
  done()
}
