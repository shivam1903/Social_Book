// Bookmark fixes: rereads start fresh, minutes-only logs leave the bookmark alone, and
// set_bookmark moves it without logging anything.
import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('bm')
try {
  const { data: books } = await admin.from('books').select('id').gt('page_count', 100).limit(3)
  const [b1, b2, b3] = books!.map((b) => b.id as string)
  const shelf = async (book: string) =>
    (
      await a.client
        .from('user_books')
        .select('status,current_page')
        .eq('user_id', a.id)
        .eq('book_id', book)
        .single()
    ).data
  const logsOf = async (book: string) =>
    (await a.client.from('reading_logs').select('pages,start_page,end_page').eq('book_id', book)).data ?? []

  // B2: minutes first on a new book, then a page.
  const m = await a.client.rpc('log_reading', { p_book: b1, p_minutes: 20 })
  check('minutes-only log saves', !m.error, m.error?.message)
  check('minutes-only log leaves no bookmark', (await shelf(b1))?.current_page === null)
  check('minutes-only log has no page range', (await logsOf(b1))[0]?.end_page === null)
  const p = await a.client.rpc('log_reading', { p_book: b1, p_end_page: 60, p_start_page: 40 })
  check(
    'page after minutes counts from the start page given',
    p.data?.[0]?.pages === 20,
    JSON.stringify(p.data),
  )

  // B3: set_bookmark moves it without a log.
  const before = (await logsOf(b1)).length
  const sb = await a.client.rpc('set_bookmark', { p_book: b1, p_page: 120 })
  check('set_bookmark works', !sb.error, sb.error?.message)
  check('bookmark moved to 120', (await shelf(b1))?.current_page === 120)
  check('set_bookmark adds no log', (await logsOf(b1)).length === before)
  const next = await a.client.rpc('log_reading', { p_book: b1, p_end_page: 130 })
  check('next log counts from the fixed bookmark', next.data?.[0]?.pages === 10, JSON.stringify(next.data))
  const bad = await a.client.rpc('set_bookmark', { p_book: b1, p_page: 30000 })
  check('set_bookmark rejects silly pages', Boolean(bad.error))
  const notMine = await a.client.rpc('set_bookmark', { p_book: b3, p_page: 5 })
  check('set_bookmark needs the book on a shelf', Boolean(notMine.error))

  // B1: read it, then read it again.
  await a.client.rpc('log_reading', { p_book: b2, p_end_page: 200 })
  await a.client.from('user_books').update({ status: 'read' }).eq('user_id', a.id).eq('book_id', b2)
  await a.client.from('user_books').update({ status: 'reading' }).eq('user_id', a.id).eq('book_id', b2)
  check('rereading clears the bookmark', (await shelf(b2))?.current_page === null)
  const again = await a.client.rpc('log_reading', { p_book: b2, p_end_page: 25 })
  check('first reread log counts from page 0', again.data?.[0]?.pages === 25, JSON.stringify(again.data))
  // G3: your edition's page count wins.
  await a.client.from('user_books').update({ page_count_override: 150 }).eq('user_id', a.id).eq('book_id', b2)
  const ov = await a.client.rpc('log_reading', { p_book: b2, p_end_page: 40 })
  check(
    'log_reading reports your edition page count',
    ov.data?.[0]?.page_count === 150,
    JSON.stringify(ov.data),
  )
  const badOv = await a.client
    .from('user_books')
    .update({ page_count_override: 0 })
    .eq('user_id', a.id)
    .eq('book_id', b2)
  check('page count override must be 1..20000', Boolean(badOv.error))
} finally {
  await deleteTestUsers([a])
  done()
}
