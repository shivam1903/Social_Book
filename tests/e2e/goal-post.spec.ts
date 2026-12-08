import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('finishing the book that reaches your goal posts a banner, once, and you can remove it', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const year = new Date().getFullYear()
  await admin!.from('profiles').update({ yearly_goal: 2, goal_year: year }).eq('id', userId)
  const { data: books } = await admin!.from('books').select('id,title').limit(3)
  const [a, b, c] = books!
  const first = await admin!
    .from('user_books')
    .insert({ user_id: userId, book_id: a.id, status: 'read', finished_at: new Date().toISOString() })
  expect(first.error).toBeNull()
  const second = await admin!.from('user_books').insert({ user_id: userId, book_id: b.id, status: 'reading' })
  expect(second.error).toBeNull()

  // The ring shows half way.
  await page.goto('/profile')
  await expect(page.getByRole('progressbar', { name: `${year} reading goal` })).toHaveAttribute(
    'aria-valuenow',
    '1',
  )

  await page.goto(`/book/${b.id}`)
  await page.getByRole('button', { name: 'Reading' }).click()
  const saved = page.waitForResponse(
    (r) => r.url().includes('user_books') && r.request().method() === 'PATCH',
  )
  await page.getByRole('radio', { name: /^Read(?!ing)/ }).click()
  await saved
  await expect(page.getByRole('button', { name: 'Read', exact: true })).toBeVisible()

  await page.goto('/')
  const post = page.getByTestId('post').filter({ has: page.getByTestId('goal-banner') })
  await expect(post).toHaveCount(1)
  await expect(post.getByTestId('goal-banner')).toContainText(`${year} goal reached`)
  await expect(post).toContainText(b.title)

  // A third book does not post again.
  await admin!
    .from('user_books')
    .insert({ user_id: userId, book_id: c.id, status: 'read', finished_at: new Date().toISOString() })
  const { count } = await admin!
    .from('posts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('kind', 'goal')
  expect(count).toBe(1)

  await post.getByRole('button', { name: 'Remove post' }).click()
  await expect(page.getByTestId('goal-banner')).toHaveCount(0)
})
