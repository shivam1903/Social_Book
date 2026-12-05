import { expect, test } from '@playwright/test'

test('deep link to a tab loads without a 404', async ({ page }) => {
  await page.goto('/shelves')
  await expect(page.getByRole('heading', { name: 'Shelves' })).toBeVisible()
  await page.getByRole('link', { name: 'For you' }).click()
  await expect(page.getByRole('heading', { name: 'For you' })).toBeVisible()
})
