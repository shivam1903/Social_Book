import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('half stars, read it again, and an earlier read', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: book } = await admin!.from('books').select('id').limit(1).single()
  await admin!.from('user_books').insert({
    user_id: userId,
    book_id: book!.id,
    status: 'read',
    started_at: '2025-03-01T10:00:00Z',
    finished_at: '2025-03-20T10:00:00Z',
  })
  await page.goto(`/book/${book!.id}`)
  const reads = page.getByTestId('read-throughs')
  await expect(reads.getByRole('heading', { name: 'Read once' })).toBeVisible()

  const saved = page.waitForResponse(
    (r) => r.url().includes('user_books') && r.request().method() === 'PATCH',
  )
  await page.getByRole('radio', { name: '3.5 stars' }).click()
  await saved
  await expect(page.getByRole('radio', { name: '3.5 stars' })).toHaveAttribute('aria-checked', 'true')

  await reads.getByRole('button', { name: 'Add an earlier read' }).click()
  await reads.getByLabel('Finished on').fill('2019-06-15')
  await reads.getByRole('button', { name: 'Save' }).click()
  await expect(reads.getByRole('heading', { name: /Read twice/ })).toBeVisible()
  await expect(reads.getByText('Finished 15 Jun 2019')).toBeVisible()

  await reads.getByRole('button', { name: 'Read it again' }).click()
  await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible()
  await expect(reads.getByText('Your first read stays in your history.')).toBeVisible()

  await expect
    .poll(
      async () =>
        (await admin!.from('user_books').select('rating,status').eq('user_id', userId).single()).data,
    )
    .toEqual({ rating: 3.5, status: 'reading' })
  const { count } = await admin!
    .from('read_throughs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  expect(count).toBe(2)
})
