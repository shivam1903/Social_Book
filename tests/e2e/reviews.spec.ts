import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('share a rated review: it shows on the book page and in the feed with stars, then goes private', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: book } = await admin!.from('books').select('id').limit(1).single()
  await admin!.from('user_books').insert({
    user_id: userId,
    book_id: book!.id,
    status: 'read',
    rating: 4.5,
    review: 'A slow start, then I could not put it down.',
  })
  await page.goto(`/book/${book!.id}`)
  await page.getByRole('button', { name: 'Share to feed' }).click()
  await expect(page.getByRole('button', { name: 'Shared' })).toBeVisible()
  const reviews = page.getByTestId('book-reviews')
  await expect(reviews).toContainText('A slow start')
  await expect(reviews.getByRole('img', { name: 'Rated 4.5 out of 5' })).toBeVisible()

  await page.goto('/')
  const post = page.getByTestId('post').first()
  await expect(post).toContainText('A slow start')
  await expect(post.getByRole('img', { name: 'Rated 4.5 out of 5' })).toBeVisible()

  await page.goto(`/book/${book!.id}`)
  await page.getByRole('button', { name: 'Make private' }).click()
  await expect(page.getByTestId('book-reviews')).toHaveCount(0)
})
