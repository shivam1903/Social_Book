import { expect, test } from '@playwright/test'

test('deep link to an app route loads and redirects to sign-in when signed out', async ({ page }) => {
  await page.goto('/shelves')
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole('heading', { name: 'Social Book' })).toBeVisible()
})
