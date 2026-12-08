import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('a 10-day streak and a 10th book each post one milestone banner', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: books } = await admin!.from('books').select('id').limit(10)
  const ids = books!.map((b) => b.id)
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)

  // Nine old reads (no post), then a fresh finish makes ten.
  await admin!.from('user_books').insert(
    ids.slice(0, 9).map((id) => ({
      user_id: userId,
      book_id: id,
      status: 'read',
      finished_at: '2020-01-01T00:00:00Z',
    })),
  )
  await admin!.from('user_books').insert({ user_id: userId, book_id: ids[9], status: 'read' })

  // Ten reading days in a row ending today.
  await admin!
    .from('reading_logs')
    .insert(
      Array.from({ length: 10 }, (_, n) => ({
        user_id: userId,
        book_id: ids[0],
        log_date: day(n),
        pages: 10,
      })),
    )
  await admin!.rpc('refresh_streak', { p_user: userId })
  await admin!.rpc('refresh_streak', { p_user: userId })

  const { data: posts } = await admin!
    .from('posts')
    .select('caption')
    .eq('user_id', userId)
    .eq('kind', 'milestone')
  expect(posts!.map((p) => p.caption).sort()).toEqual(['books:10', 'streak:10'])

  await page.goto('/')
  await expect(page.getByTestId('milestone-banner')).toHaveCount(2)
  await expect(page.getByTestId('milestone-banner').filter({ hasText: 'Day streak' })).toContainText('10')
})
