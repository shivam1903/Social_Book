import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('long book blurbs open with Read more and close with Show less', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data } = await admin!
    .from('books')
    .select('id,description')
    .not('description', 'is', null)
    .limit(200)
  const book = data!.find((b) => (b.description as string).length > 900)
  test.skip(!book, 'no long blurb in the catalogue')
  await page.goto(`/book/${book!.id}`)
  const more = page.getByRole('button', { name: 'Read more' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  const about = page.locator('#book-about')
  const short = (await about.boundingBox())!.height
  await more.click()
  await expect(page.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  expect((await about.boundingBox())!.height).toBeGreaterThan(short)
  await page.getByRole('button', { name: 'Show less' }).click()
  await expect(more).toBeVisible()
})
