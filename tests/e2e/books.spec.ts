import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('search -> book page -> shelve and rate -> shelves tab counts', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  try {
    await page.goto('/search')
    await page.getByRole('searchbox', { name: 'Search books' }).fill('hobbit')
    await page
      .getByRole('button', { name: /The Hobbit/i })
      .first()
      .click()
    await expect(page.getByRole('heading', { level: 1, name: /Hobbit/i })).toBeVisible()

    await page.getByRole('button', { name: 'Reading' }).click()
    await expect(page.getByRole('button', { name: 'Reading' })).toHaveAttribute('aria-pressed', 'true')
    const saved = page.waitForResponse(
      (r) => r.url().includes('user_books') && r.request().method() === 'PATCH',
    )
    await page.getByRole('radio', { name: '4 stars' }).click()
    await saved

    await page.goto('/shelves')
    await expect(page.getByRole('tab', { name: /Reading\s*1/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: /Want to read\s*0/ })).toBeVisible()
    await expect(page.getByRole('radio', { name: '4 stars' })).toHaveAttribute('aria-checked', 'true')
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
