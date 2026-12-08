import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'
import { anyLine, lines } from './copyLines.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('follow a reader, see their new log on top, kudos persists, profile page', async ({ page, baseURL }) => {
  const meId = await signInNewUser(page, baseURL!)
  await markOnboarded(meId)
  // Friend B, signed in through the API.
  const email = `test-e2e-b-${Date.now()}@example.com`
  const password = `pw-${crypto.randomUUID()}`
  const { data: created } = await admin!.auth.admin.createUser({ email, password, email_confirm: true })
  const bId = created.user!.id
  const bName = `e2e_b_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  await admin!
    .from('profiles')
    .update({ username: bName, display_name: 'Bee Reader', onboarded: true })
    .eq('id', bId)
  try {
    await page.goto('/people')
    await page.getByRole('searchbox', { name: 'Search people' }).fill(bName)
    // Wait for the search result: the suggested readers also have Follow buttons.
    const card = page.getByTestId('reader-card').filter({ hasText: `@${bName}` })
    await card.getByRole('button', { name: 'Follow' }).click()
    await expect(card.getByRole('button', { name: 'Following' })).toBeVisible()

    const b = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    })
    await b.auth.signInWithPassword({ email, password })
    const { data: book } = await admin!.from('books').select('id,title').limit(1).single()
    const log = await b.rpc('log_reading', { p_book: book!.id, p_pages: 33, p_note: 'from B' })
    expect(log.error).toBeNull()

    await page.goto('/')
    const first = page.getByTestId('post').first()
    await expect(first).toContainText('Bee Reader')
    await expect(first).toContainText(/33 pages/)
    await expect(first.getByText('Pages', { exact: true }).locator('..')).toContainText('33')

    await first.getByRole('button', { name: 'Cheers (0)' }).click()
    await expect(first.getByRole('button', { name: 'Cheers (1)' })).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(800)
    await page.reload()
    await expect(page.getByTestId('post').first().getByRole('button', { name: 'Cheers (1)' })).toBeVisible()

    await page
      .getByTestId('post')
      .first()
      .getByRole('button', { name: /Comments/ })
      .click()
    await page.getByLabel('Write a comment').fill('Nice pace!')
    await page.getByRole('button', { name: 'Post' }).click()
    await expect(page.getByRole('dialog', { name: 'Comments' })).toContainText('Nice pace!')
    await page.getByRole('button', { name: 'Close' }).click()

    await page.goto(`/u/${bName}`)
    await expect(page.getByRole('heading', { name: 'Bee Reader' })).toBeVisible()
    await expect(page.getByText('Pages this month').locator('..')).toContainText('33')
    await expect(
      page.getByTestId('post').first().getByText('Pages', { exact: true }).locator('..'),
    ).toContainText('33')
  } finally {
    await admin!.auth.admin.deleteUser(meId)
    await admin!.auth.admin.deleteUser(bId)
  }
})

test('a new reader with no friends still gets a feed to browse', async ({ page, baseURL }) => {
  const meId = await signInNewUser(page, baseURL!)
  await markOnboarded(meId)
  await page.goto('/')
  await expect(page.getByText(anyLine(lines.empty.feed))).toBeVisible()
  const trending = page.getByRole('list', { name: 'Trending this week' })
  await expect(trending.getByRole('link').first()).toBeVisible({ timeout: 20_000 })
  await expect(
    page.getByRole('list', { name: 'New and talked about' }).getByRole('link').first(),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Readers to follow' })).toBeVisible()
  await trending.getByRole('link').first().click()
  await expect(page).toHaveURL(/\/book\//)
})
