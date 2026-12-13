// Signup funnel: onboarding_step only moves forward, finishing stamps it, the first log and
// first post are stamped once, and signup_funnel() is closed to signed-in readers.
import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('onb')
try {
  const step = async () =>
    (await admin.from('profiles').select('*').eq('id', a.id).single()).data as Record<string, unknown>

  check('new reader starts at chapter 1', (await step()).onboarding_step === 1)
  await a.client.from('profiles').update({ onboarding_step: 4 }).eq('id', a.id)
  await a.client.from('profiles').update({ onboarding_step: 2 }).eq('id', a.id)
  check('step never goes back down', (await step()).onboarding_step === 4)

  await a.client.from('profiles').update({ onboarded: true, onboarding_skipped_from: 4 }).eq('id', a.id)
  let p = await step()
  check('finishing sets step 7 and onboarded_at', p.onboarding_step === 7 && !!p.onboarded_at)
  check('skip chapter saved', p.onboarding_skipped_from === 4)
  check('no first log yet', p.first_log_at === null)

  const { data: books } = await admin.from('books').select('id').gt('page_count', 100).limit(1)
  const log = await a.client.rpc('log_reading', { p_book: books![0].id, p_end_page: 12 })
  check('log works', !log.error, JSON.stringify(log.error))
  p = await step()
  const firstLog = p.first_log_at
  check('first log stamped', !!firstLog)
  await a.client.rpc('log_reading', { p_book: books![0].id, p_end_page: 20 })
  check('first log stamped only once', (await step()).first_log_at === firstLog)

  const post = await a.client.from('posts').insert({ user_id: a.id, kind: 'finished', book_id: books![0].id })
  check('post works', !post.error, JSON.stringify(post.error))
  check('first post stamped', !!(await step()).first_post_at)

  const denied = await a.client.rpc('signup_funnel')
  check('readers cannot run signup_funnel', !!denied.error)
  const funnel = await admin.rpc('signup_funnel')
  check('service role gets 11 funnel rows', funnel.data?.length === 11, JSON.stringify(funnel.error))
  const signedUp = funnel.data?.find((r: { step_order: number }) => r.step_order === 0)
  check('test users left out of the funnel', !!signedUp && signedUp.readers < 100)
} finally {
  await deleteTestUsers([a])
  done()
}
