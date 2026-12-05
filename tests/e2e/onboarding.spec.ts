import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'

// Needs SUPABASE_URL and SUPABASE_SECRET_KEY (from .env.local) to mint a
// magic link for a throwaway user, the same link the email would contain.
const url = process.env.SUPABASE_URL
const secret = process.env.SUPABASE_SECRET_KEY
const admin = url && secret ? createClient(url, secret, { auth: { persistSession: false } }) : null

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('new user: sign-up -> onboarding -> feed, taste survives reload', async ({ page, baseURL }) => {
  const email = `test-e2e-${Date.now()}@example.com`
  const { data, error } = await admin!.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: baseURL },
  })
  if (error) throw error
  // generateLink with an unknown email creates the user (sign-up).
  const userId = data.user.id
  try {
    await page.goto(data.properties.action_link)
    await expect(page).toHaveURL(/\/onboarding$/)

    await page.getByLabel('Username').fill(`e2e_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`)
    await page.getByLabel('Display name').fill('E2E Reader')
    await page.getByRole('button', { name: 'Next' }).click()

    for (const g of ['Fantasy', 'Mystery', 'Poetry']) await page.getByRole('button', { name: g }).click()
    await page.getByRole('button', { name: 'Cozy' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    // Step 3: pick 3 favourites from search.
    await page.getByRole('searchbox', { name: 'Search books' }).fill('tolkien')
    const add = page.getByRole('button', { name: /^Add .* to favourites$/ })
    for (let i = 1; i <= 3; i++) {
      await add.first().click()
      await expect(page.getByText(`${i} of 3–5 picked`)).toBeVisible()
    }
    await page.getByRole('button', { name: 'Start reading' }).click()

    await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`))
    await expect(page.getByRole('heading', { name: 'Feed' })).toBeVisible()

    // Change taste in Profile > Edit taste, then reload.
    await page.goto('/profile/taste')
    await page.getByRole('button', { name: 'Thriller' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    await page.reload()
    await expect(page.getByText(/Thriller/)).toBeVisible()

    // Favourites were saved as Read, 5 stars.
    await page.goto('/shelves')
    await expect(page.getByRole('tab', { name: /Read\s*3/ })).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
