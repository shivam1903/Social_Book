import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
try {
  // Open Library is slow, so the first search may take a while; it caches.
  let t = Date.now()
  const remote = await a.client.functions.invoke('book-search', { body: { q: 'project hail mary' } })
  const hit = (remote.data?.books ?? []).find((x: { title: string }) => /hail mary/i.test(x.title))
  check(
    'book-search finds Project Hail Mary',
    Boolean(hit),
    `${Date.now() - t} ms, ${remote.error?.message ?? 'ok'}`,
  )

  t = Date.now()
  const local = await a.client.rpc('search_books', { p_query: 'project hail mary' })
  const ms = Date.now() - t
  const localHit = (local.data ?? []).find((x: { title: string; cover_url: string }) =>
    /hail mary/i.test(x.title),
  )
  check(
    'cached search returns it with a cover in under 2 s',
    Boolean(localHit?.cover_url) && ms < 2000,
    `${ms} ms`,
  )

  await b.client.functions.invoke('book-search', { body: { q: 'project hail mary' } })
  const { count } = await admin
    .from('books')
    .select('id', { count: 'exact', head: true })
    .eq('ol_work_key', hit?.ol_work_key ?? '')
  check('second user searching does not duplicate the book', count === 1, `rows=${count}`)

  const ins = await a.client.from('books').insert({ ol_work_key: '/works/FAKE', title: 'x' })
  check('browser cannot insert into books', Boolean(ins.error))

  const add = await a.client.from('user_books').insert({ user_id: a.id, book_id: hit.id, status: 'reading' })
  check('A can shelve a book', !add.error, add.error?.message)
  const rate = await a.client
    .from('user_books')
    .update({ rating: 4 })
    .eq('user_id', a.id)
    .eq('book_id', hit.id)
  check('A can rate it', !rate.error)

  const peek = await b.client.from('user_books').select('*').eq('user_id', a.id)
  check('B cannot see A shelves', (peek.data ?? []).length === 0)

  const sneak = await b.client.from('user_books').insert({ user_id: a.id, book_id: hit.id })
  check('B cannot write to A shelves', Boolean(sneak.error))

  const total = await admin.from('books').select('id', { count: 'exact', head: true })
  const missing = await admin.from('books').select('id', { count: 'exact', head: true }).is('embedding', null)
  check('catalogue has 1,500+ books', (total.count ?? 0) >= 1500, `${total.count}`)
  // Bulk adds embed lazily (discover fills a few per feed visit; seed-catalog --embed-only backfills).
  check(
    'nearly every book has an embedding',
    (missing.count ?? 0) <= Math.max(50, (total.count ?? 0) * 0.1),
    `missing=${missing.count}`,
  )
} finally {
  await deleteTestUsers([a, b])
  done()
}
