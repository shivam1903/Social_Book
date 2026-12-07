import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('Add past reads suggests your authors and their series, and lists unread books first', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: archer } = await admin!
    .from('books')
    .select('id,title')
    .is('dup_of', null)
    .eq('junk', false)
    .in('title', ['Kane & Abel', 'Not a Penny More, Not a Penny Less'])
    .filter('authors', 'cs', '{"Jeffrey Archer"}')
  await admin!
    .from('user_books')
    .insert(archer!.map((b) => ({ user_id: userId, book_id: b.id, status: 'read' })))

  await page.goto('/add-past')
  await page.getByRole('tab', { name: 'Search' }).click()
  await page
    .getByRole('list', { name: 'Authors you read' })
    .getByRole('button', { name: 'Jeffrey Archer' })
    .click()
  const rows = page
    .locator('li')
    .filter({ has: page.locator('button:has-text("Pick"), span:has-text("On Read")') })
  await expect(rows.first()).toBeVisible()
  await expect(page.getByText('On Read').first()).toBeVisible({ timeout: 15_000 })
  // Books already on Read come after every unread one.
  const labels = await rows.evaluateAll((els) =>
    els.map((e) => (e.textContent?.includes('On Read') ? 'read' : 'new')),
  )
  expect(labels.indexOf('read')).toBeGreaterThan(0)
  expect(labels.slice(labels.indexOf('read')).every((l) => l === 'read')).toBe(true)

  await page.getByRole('tab', { name: 'Series' }).click()
  const suggested = page.getByRole('list', { name: 'Suggested series' })
  await expect(suggested).toBeVisible()
  await expect(
    suggested.getByRole('button', { name: /Clifton Chronicles|William Warwick/ }).first(),
  ).toBeVisible()
})
