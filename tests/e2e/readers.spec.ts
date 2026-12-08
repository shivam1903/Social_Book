import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'
import { anyLine, lines } from './copyLines.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('Find friends shows reader cards with recent covers, counts and a social filter', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await page.goto('/people')
  await page.getByRole('searchbox', { name: 'Search people' }).fill('arjun_pages')
  const card = page.getByTestId('reader-card').filter({ hasText: '@arjun_pages' })
  await expect(card).toBeVisible()
  // Demo readers share their shelves with everyone, so a stranger sees their covers.
  await expect(
    card
      .getByRole('link', { name: /recent books/ })
      .locator('img')
      .first(),
  ).toBeVisible()
  await expect(card).toContainText(/\d+ read · \d+ followers?/)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/readers.png` })
  await page.getByRole('button', { name: 'On LinkedIn' }).click()
  await expect(page.getByRole('button', { name: 'On LinkedIn' })).toHaveAttribute('aria-pressed', 'true')
  await card
    .or(page.getByText(anyLine(lines.empty.socialFilter)))
    .first()
    .waitFor()
  await page.getByRole('button', { name: 'All' }).click()
  await card.getByRole('button', { name: 'Follow', exact: true }).click()
  await expect(card.getByRole('button', { name: /Following/ })).toBeVisible()
})
