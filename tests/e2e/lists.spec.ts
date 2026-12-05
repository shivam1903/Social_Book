import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('For you lists: open a genre list, ask for a mood, add a book', async ({ page, baseURL }) => {
  test.setTimeout(150_000)
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await admin!
    .from('profiles')
    .update({ genres: ['Mystery', 'Fantasy', 'Classics'] })
    .eq('id', userId)
  const { data: favs } = await admin!
    .from('books')
    .select('id')
    .contains('subjects', ['Mystery'])
    .not('embedding', 'is', null)
    .order('popularity', { ascending: false })
    .limit(3)
  await admin!
    .from('user_books')
    .insert(
      favs!.map((b) => ({ user_id: userId, book_id: b.id, status: 'read', rating: 5, favourite: true })),
    )

  await page.goto('/for-you')
  await page.getByRole('tab', { name: 'Lists' }).click()
  await page.getByRole('region', { name: 'Your genres' }).getByRole('button', { name: 'Mystery' }).click()
  await page.getByRole('button', { name: 'Make my list' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mystery')
  const items = page.getByTestId('list-item')
  await expect(items.first()).toBeVisible({ timeout: 60_000 })
  expect(await items.count()).toBeGreaterThanOrEqual(3)

  await items.first().getByRole('button', { name: 'Want to read' }).click()
  await expect(items.first().getByText('On your shelves')).toBeVisible()

  // Back on the Lists tab (Mystery still picked), add a mood and your own words.
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Mystery', pressed: true }).first()).toBeVisible()
  await page.getByRole('region', { name: 'Moods' }).getByRole('button', { name: 'Cozy' }).click()
  await page.getByLabel('What are you in the mood for?').fill('set in a small village')
  await page.getByRole('button', { name: 'Make my list' }).click()
  await expect(page.getByRole('list', { name: 'Your picks' })).toContainText('Cozy')
  await expect(page.getByText('“set in a small village”')).toBeVisible()
  await expect(page.getByTestId('list-item').first()).toBeVisible({ timeout: 90_000 })
  await page.goBack()
  await expect(page.getByRole('region', { name: 'Your recent lists' })).toBeVisible()
})
