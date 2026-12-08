import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('a book shows its average rating and how many readers saved it', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  // A book nobody has shelved yet.
  const { data: shelved } = await admin!.from('user_books').select('book_id').limit(2000)
  const used = new Set((shelved ?? []).map((r) => r.book_id))
  const { data: books } = await admin!.from('books').select('id').limit(300)
  const book = books!.find((b) => !used.has(b.id))!

  await page.goto(`/book/${book.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByTestId('book-stats')).toHaveCount(0)

  await admin!.from('user_books').insert({ user_id: userId, book_id: book.id, status: 'read', rating: 4.5 })
  await page.reload()
  const stats = page.getByTestId('book-stats')
  await expect(stats.getByLabel('Average rating 4.5 from 1 reader')).toBeVisible()
  await expect(stats).toContainText('Saved by 1 reader')
})
