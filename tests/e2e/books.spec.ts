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

    await page.getByRole('button', { name: 'Want to read' }).click()
    await page.getByRole('button', { name: 'Shelf options' }).click()
    await page.getByRole('radio', { name: /^Reading/ }).click()
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible()
    const saved = page.waitForResponse(
      (r) => r.url().includes('user_books') && r.request().method() === 'PATCH',
    )
    await page.getByRole('radio', { name: '4 stars' }).click()
    await saved

    await page.goto('/shelves')
    await expect(page.getByRole('tab', { name: /Reading\s*1/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: /Want to read\s*0/ })).toBeVisible()
    await expect(page.getByRole('radio', { name: '4 stars' })).toHaveAttribute('aria-checked', 'true')

    // Did not finish, and only you can see it.
    await page
      .getByRole('link', { name: /Hobbit/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'Reading' }).click()
    const dialog = page.getByRole('dialog', { name: 'Shelf options' })
    await expect(dialog.getByRole('radio', { name: /^Reading/ })).toHaveAttribute('aria-checked', 'true')
    await dialog.getByRole('radio', { name: 'Only me' }).click()
    await expect(dialog.getByText('Still shapes your For you picks')).toBeVisible()
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/shelf-menu.png` })
    await dialog.getByRole('radio', { name: /^Did not finish/ }).click()
    await expect(page.getByRole('button', { name: 'Did not finish' })).toBeVisible()
    await expect
      .poll(
        async () =>
          (await admin!.from('user_books').select('status,visibility').eq('user_id', userId).single()).data,
      )
      .toEqual({ status: 'dnf', visibility: 'private' })
    await page.goto('/shelves')
    await page.getByRole('tab', { name: /Did not finish\s*1/ }).click()
    await expect(page.getByRole('link', { name: /Hobbit/ }).first()).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
