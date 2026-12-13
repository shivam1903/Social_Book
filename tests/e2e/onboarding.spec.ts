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

    const shot = (n: string) =>
      process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}/onb-${n}.png`, fullPage: true })
    await page.getByLabel('Your name').fill('E2E Reader')
    await page.getByLabel('Username').fill(`e2e_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`)
    await shot('1')
    await page.getByRole('button', { name: 'Turn the page' }).click()

    // Step 2: taste and habits.
    for (const g of ['Fantasy', 'Mystery', 'Poetry']) await page.getByRole('button', { name: g }).click()
    await page.getByRole('button', { name: 'Cozy' }).click()
    await page.getByRole('button', { name: 'Through my ears' }).click()
    await page.getByRole('radio', { name: 'A few times a week' }).click()
    await shot('2')
    await page.getByRole('button', { name: 'Turn the page' }).click()

    // Step 3: this year's goal.
    await page.getByRole('radio', { name: /^24 books/ }).click()
    await shot('3')
    await page.getByRole('button', { name: 'Turn the page' }).click()

    // Step 4: import is offered; books are optional, so it can be skipped with none.
    await expect(page.getByTestId('onboarding-import')).toContainText(
      'Moving in from Goodreads or StoryGraph?',
    )
    await expect(page.getByRole('button', { name: 'Skip for now' })).toBeEnabled()
    // Pick 3 favourites from search instead.
    await page.getByRole('searchbox', { name: 'Search books' }).fill('tolkien')
    const add = page.getByRole('button', { name: /^Add .* to favourites$/ })
    for (let i = 1; i <= 3; i++) {
      await add.first().click()
      await expect(page.getByText(`${i} of up to 5 picked (optional)`)).toBeVisible()
    }
    await shot('4')
    await page.getByRole('button', { name: 'Turn the page' }).click()

    // Step 5: socials are optional.
    await expect(page.getByTestId('social-instagram_handle')).toBeVisible()
    await shot('5')
    await page.getByRole('button', { name: 'Skip for now' }).click()

    // Step 6: follow a reader. Suggestions come from live data, so take the
    // first card offering a Follow button instead of a fixed username.
    const followable = page
      .getByTestId('reader-card')
      .filter({ has: page.getByRole('button', { name: 'Follow', exact: true }) })
      .first()
    await expect(followable).toBeVisible()
    // Pin the card by its profile link so it stays found after the button flips to Following.
    const href = await followable.getByRole('link').first().getAttribute('href')
    const card = page.getByTestId('reader-card').filter({ has: page.locator(`a[href="${href}"]`) })
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Follow', exact: true }).click()
    await expect(card.getByRole('button', { name: /Following/ })).toBeVisible()
    await shot('6')
    await page.getByRole('button', { name: 'Open the first page' }).click()

    await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`))
    await expect(page.getByTestId('streak-card')).toBeVisible()

    // The funnel remembers the finish.
    const { data: prof } = await admin!
      .from('profiles')
      .select('onboarding_step,onboarding_skipped_from,onboarded_at')
      .eq('id', userId)
      .single()
    expect(prof).toMatchObject({ onboarding_step: 7, onboarding_skipped_from: null })
    expect(prof!.onboarded_at).toBeTruthy()

    // Change taste in Profile > Edit taste, then reload.
    await page.goto('/profile/taste')
    await page.getByRole('button', { name: 'Thriller' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    await page.reload()
    await expect(page.getByText(/Thriller/)).toBeVisible()

    const { data: me } = await admin!
      .from('profiles')
      .select('reading_formats,reading_frequency,yearly_goal,goal_year')
      .eq('id', userId)
      .single()
    expect(me).toEqual({
      reading_formats: ['audio'],
      reading_frequency: 'weekly',
      yearly_goal: 24,
      goal_year: new Date().getFullYear(),
    })
    await page.goto('/profile')
    await expect(page.getByTestId('goal-card')).toContainText('of 24 books')

    // Favourites were saved as Read, 5 stars.
    await page.goto('/shelves')
    await expect(page.getByRole('tab', { name: /Read\s*3/ })).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('onboarding resumes at the saved chapter; skip the rest lands on the feed with leftovers', async ({
  page,
  baseURL,
}) => {
  const email = `test-e2e-skip-${Date.now()}@example.com`
  const { data, error } = await admin!.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: baseURL },
  })
  if (error) throw error
  const userId = data.user.id
  try {
    await page.goto(data.properties.action_link)
    await expect(page).toHaveURL(/\/onboarding$/)
    await page.getByLabel('Your name').fill('E2E Skipper')
    await page.getByLabel('Username').fill(`e2e_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`)
    await page.getByRole('button', { name: 'Turn the page' }).click()
    for (const g of ['Fantasy', 'Mystery', 'Poetry']) await page.getByRole('button', { name: g }).click()
    await page.getByRole('button', { name: 'Turn the page' }).click()
    await expect(page.getByText('Chapter 3 of 6')).toBeVisible()

    // Leave and come back: we reopen at chapter 3, not chapter 1.
    await page.reload()
    await expect(page.getByText('Chapter 3 of 6')).toBeVisible()
    await page.getByRole('button', { name: 'Skip', exact: true }).click()

    await expect(page.getByText('Chapter 4 of 6')).toBeVisible()
    await page.getByRole('button', { name: 'Skip the rest, take me to my feed' }).click()
    await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`))

    const leftovers = page.getByTestId('setup-leftovers')
    await expect(leftovers.getByRole('link')).toHaveText([
      'Bring your bookshelf',
      'Link your socials',
      'Find your reading crew',
    ])
    const { data: prof } = await admin!
      .from('profiles')
      .select('onboarded,onboarding_step,onboarding_skipped_from')
      .eq('id', userId)
      .single()
    expect(prof).toEqual({ onboarded: true, onboarding_step: 7, onboarding_skipped_from: 4 })

    // No book on Reading yet: the first-log card asks what they're reading, then opens Log on it.
    const firstLog = page.getByTestId('first-log-card')
    await firstLog.getByRole('button', { name: 'Pick my current book' }).click()
    await firstLog.getByRole('searchbox', { name: 'Search books' }).fill('tolkien')
    await firstLog.getByRole('button', { name: /^Reading / }).first().click()
    await expect(page).toHaveURL(/\/log\?book=/)
    await page.getByLabel('Page number', { exact: true }).fill('12')
    await page.getByRole('button', { name: 'Bookmark today' }).click()
    await expect(page.getByRole('status')).toContainText('Logged 12 pages')
    await page.goto('/')
    await expect(page.getByTestId('streak-card')).toBeVisible()
    await expect(firstLog).toHaveCount(0)

    await leftovers.getByRole('button', { name: 'Got it' }).click()
    await expect(leftovers).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('streak-card')).toBeVisible()
    await expect(leftovers).toHaveCount(0)
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
