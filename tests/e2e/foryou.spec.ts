import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('For you: ranked picks with fit and reason; add and dismiss', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: favs } = await admin!
    .from('books')
    .select('id')
    .contains('subjects', ['Mystery'])
    .order('popularity', { ascending: false })
    .limit(3)
  await admin!
    .from('user_books')
    .insert(
      favs!.map((b) => ({ user_id: userId, book_id: b.id, status: 'read', rating: 5, favourite: true })),
    )
  try {
    await page.goto('/for-you')
    const cards = page.getByTestId('rec')
    await expect(cards.first()).toBeVisible({ timeout: 30_000 })
    await expect(cards.first().getByLabel(/% fit$/)).toBeVisible()
    await expect(cards.first()).toContainText(/Similar to|Matches|recommended|.{12,}/)

    const firstTitle = await cards.first().getByRole('link').nth(1).textContent()
    await cards.first().getByRole('button', { name: 'Not for me' }).click()
    await expect(page.getByTestId('rec').first().getByRole('link').nth(1)).not.toHaveText(firstTitle!)

    await page.getByTestId('rec').first().getByRole('button', { name: 'Add' }).click()
    await expect(page.getByTestId('rec').first().getByText('Added')).toBeVisible()
    await page.getByRole('tab', { name: /Up next/ }).click()
    await expect(page.getByTestId('rec').first()).toBeVisible({ timeout: 30_000 })
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
