import { check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
try {
  const own = await a.client.from('profiles').select('*').eq('id', a.id).single()
  check('sign-up trigger created a profile row', !own.error && own.data?.id === a.id)

  const uname = `reader_${Date.now() % 1e8}`
  const set = await a.client
    .from('profiles')
    .update({ username: uname, genres: ['Fantasy'] })
    .eq('id', a.id)
  check('owner can update own profile', !set.error, set.error?.message)

  const avail = await b.client.rpc('username_available', { p_username: uname })
  check('taken username reported unavailable', avail.data === false)

  const dup = await b.client.from('profiles').update({ username: uname }).eq('id', b.id)
  check('duplicate username rejected by DB', Boolean(dup.error))

  const read = await b.client.from('profiles').select('*').eq('id', a.id)
  check('B cannot read A profile', (read.data ?? []).length === 0)

  const edit = await b.client.from('profiles').update({ display_name: 'hacked' }).eq('id', a.id).select()
  check('B cannot edit A profile', (edit.data ?? []).length === 0)

  const streak = await a.client.from('profiles').update({ streak_days: 999 }).eq('id', a.id)
  check('derived columns are not writable from the browser', Boolean(streak.error))

  const after = await a.client.from('profiles').select('display_name,genres').eq('id', a.id).single()
  check(
    'A profile untouched and genres persisted',
    after.data?.display_name !== 'hacked' && after.data?.genres[0] === 'Fantasy',
  )
} finally {
  await deleteTestUsers([a, b])
  done()
}
