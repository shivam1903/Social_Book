import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
try {
  // Streak maths with fixed dates.
  const s = async (dates: string[], today: string) =>
    (await a.client.rpc('streak_from_dates', { p_dates: dates, p_today: today })).data?.[0]
  check(
    '3 consecutive days ending today = 3',
    (await s(['2026-12-03', '2026-12-04', '2026-12-05'], '2026-12-05'))?.current_streak === 3,
  )
  check(
    'nothing yet today still counts yesterday',
    (await s(['2026-12-03', '2026-12-04'], '2026-12-05'))?.current_streak === 2,
  )
  const missed = await s(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-05')
  check('missed a day resets current, keeps best', missed?.current_streak === 0 && missed?.best_streak === 3)
  check(
    'duplicate logs on one day count once',
    (await s(['2026-12-05', '2026-12-05'], '2026-12-05'))?.current_streak === 1,
  )

  // Real log through the RPC uses the profile time zone.
  await admin.from('profiles').update({ time_zone: 'Asia/Kolkata' }).eq('id', a.id)
  const { data: book } = await admin.from('books').select('id').limit(1).single()
  const log = await a.client.rpc('log_reading', { p_book: book!.id, p_pages: 20, p_note: 'great chapter' })
  check('log_reading works', !log.error, log.error?.message)
  check('first log gives a 1-day streak', log.data?.[0]?.current_streak === 1)

  const kolkataToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const { data: logs } = await a.client.from('reading_logs').select('log_date').eq('user_id', a.id)
  check(
    "log_date is the user's local date",
    logs?.[0]?.log_date === kolkataToday,
    `${logs?.[0]?.log_date} vs ${kolkataToday}`,
  )

  const { data: posts } = await a.client.from('posts').select('kind,log_id').eq('user_id', a.id)
  check('log created a posts row', posts?.length === 1 && posts[0].kind === 'log')

  const { data: ub } = await a.client
    .from('user_books')
    .select('status')
    .eq('user_id', a.id)
    .eq('book_id', book!.id)
    .single()
  check('logged book is on Reading shelf', ub?.status === 'reading')

  const bad = await a.client.rpc('log_reading', { p_book: book!.id })
  check('log with neither pages nor minutes rejected', Boolean(bad.error))

  // Storage: own folder only.
  const img = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
  const own = await a.client.storage
    .from('quotes')
    .upload(`${a.id}/t.jpg`, img, { contentType: 'image/jpeg' })
  check('A can upload to own quotes folder', !own.error, own.error?.message)
  const other = await b.client.storage
    .from('quotes')
    .upload(`${a.id}/evil.jpg`, img, { contentType: 'image/jpeg' })
  check('B cannot upload to A folder', Boolean(other.error))
  const peek = await b.client.storage.from('quotes').createSignedUrl(`${a.id}/t.jpg`, 60)
  check('B cannot get a signed URL for A photo', Boolean(peek.error))
  const bLogs = await b.client.from('reading_logs').select('id').eq('user_id', a.id)
  check('B cannot read A logs', (bLogs.data ?? []).length === 0)
  await admin.storage.from('quotes').remove([`${a.id}/t.jpg`])
} finally {
  await deleteTestUsers([a, b])
  done()
}
