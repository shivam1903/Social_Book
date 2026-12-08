import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('laptop width: side menu, search bar and right column; phone keeps bottom tabs', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const meId = await signInNewUser(page, baseURL!)
  await markOnboarded(meId)
  await page.goto('/')
  const menu = page.getByRole('navigation', { name: 'Sections' })
  await expect(menu).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
  await expect(
    page.getByRole('complementary', { name: 'Your reading' }).getByRole('heading', { name: 'Last 12 weeks' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log a read' })).toBeVisible()
  await menu.getByRole('link', { name: 'Shelves' }).click()
  await expect(page).toHaveURL(/\/shelves/)

  await page.setViewportSize({ width: 375, height: 800 })
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Your reading' })).toHaveCount(0)
})
