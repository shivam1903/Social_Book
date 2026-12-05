import { expect, test } from '@playwright/test'
import { admin } from './fixtures.ts'

// Smoke test against the deployed site. Run with: LIVE_URL=https://... npm run e2e -- live
const LIVE = process.env.LIVE_URL
test.skip(!LIVE || !admin, 'set LIVE_URL (and Supabase keys) to run')

test('live site: magic link sign-in lands in onboarding, deep links work', async ({ page }) => {
  await page.goto(`${LIVE}/sign-in`)
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible()

  const email = `test-live-${Date.now()}@example.com`
  const { data, error } = await admin!.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: LIVE },
  })
  if (error) throw error
  try {
    await page.goto(data.properties.action_link)
    await expect(page).toHaveURL(new RegExp(`^${LIVE}/onboarding$`))
    await page.goto(`${LIVE}/shelves`)
    await expect(page).toHaveURL(/\/onboarding$/) // not onboarded yet, but signed in
  } finally {
    await admin!.auth.admin.deleteUser(data.user.id)
  }
})
