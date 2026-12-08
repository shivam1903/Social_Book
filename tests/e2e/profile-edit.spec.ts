import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'
import { anyLine, lines } from './copyLines.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('edit profile (photo, bio, socials) and open followers and following lists', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: other } = await admin!
    .from('profiles')
    .select('id,username')
    .eq('username', 'arjun_pages')
    .single()
  await admin!.from('follows').insert({ follower_id: other!.id, followee_id: userId })

  await page.goto('/profile')
  await page.getByRole('link', { name: 'Edit profile' }).click()
  await expect(page.getByRole('heading', { name: 'Edit profile' })).toBeVisible()
  await page
    .getByLabel('Profile photo')
    .setInputFiles(fileURLToPath(new URL('./assets/shelf-spines.jpg', import.meta.url)))
  await expect(page.getByRole('button', { name: 'Change photo' })).toBeVisible()
  await expect(page.locator('form img')).toHaveJSProperty('complete', true)
  await page.getByLabel('Bio').fill('Mostly thrillers on the metro')
  // X says whether an account exists; the profile pages themselves aren't loaded in tests.
  await page.route('**/functions/v1/check-social', (r) =>
    r.fulfill({ json: { exists: !r.request().postDataJSON().handle.includes('nobody') } }),
  )
  await page.context().route(/https:\/\/(x|www\.instagram)\.com\//, (r) => r.fulfill({ body: 'profile' }))
  const x = page.getByTestId('social-x_handle')
  const yes = x.getByRole('button', { name: 'Yes, that’s me' })
  await x.getByRole('button', { name: 'Connect' }).click()
  await page.getByLabel('X profile link or username').fill('nobody_here_123')
  await expect(x.getByRole('alert')).toHaveText(/couldn’t find @nobody_here_123 on X/)
  await page.getByLabel('X profile link or username').fill('https://x.com/test_reader')
  await expect(x.getByTestId('social-check')).toContainText('x.com/test_reader')
  await expect(x.getByRole('alert')).toHaveCount(0)
  await expect(yes).toBeDisabled()
  const popup = page.waitForEvent('popup')
  await x.getByRole('link', { name: 'Open to check' }).click()
  expect((await popup).url()).toBe('https://x.com/test_reader')
  await (await popup).close()
  await yes.click()
  await expect(x.getByRole('link', { name: '@test_reader' })).toHaveAttribute(
    'href',
    'https://x.com/test_reader',
  )
  const ig = page.getByTestId('social-instagram_handle')
  await ig.getByRole('button', { name: 'Connect' }).click()
  await page.getByLabel('Instagram profile link or username').fill('has space')
  await expect(page.getByText('That doesn’t look like a valid Instagram profile.')).toBeVisible()
  await page.getByLabel('Instagram profile link or username').fill('@test.reader')
  const igPopup = page.waitForEvent('popup')
  await ig.getByRole('link', { name: 'Open to check' }).click()
  await (await igPopup).close()
  await ig.getByRole('button', { name: 'Yes, that’s me' }).click()
  // A LinkedIn draft that was never confirmed isn't saved.
  await page.getByTestId('social-linkedin_handle').getByRole('button', { name: 'Connect' }).click()
  await page.getByLabel('LinkedIn profile link or username').fill('not-confirmed')
  await expect(page.getByRole('link', { name: 'Edit taste' })).toBeVisible()
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/edit.png`, fullPage: true })
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByText('Mostly thrillers on the metro')).toBeVisible()
  await expect(page.getByRole('link', { name: 'X: test_reader' })).toHaveAttribute(
    'href',
    'https://x.com/test_reader',
  )
  await expect(page.getByRole('link', { name: 'Instagram: test.reader' })).toBeVisible()
  await expect(page.getByRole('link', { name: /LinkedIn/ })).toHaveCount(0)
  const { data: me } = await admin!.from('profiles').select('avatar_url').eq('id', userId).single()
  expect(me!.avatar_url).toContain('/avatars/')

  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/profile.png` })
  await page.getByRole('link', { name: /1 follower$/ }).click()
  await expect(page.getByTestId('follow-list')).toContainText('@arjun_pages')
  await page.getByRole('link', { name: 'Following' }).click()
  await expect(page.getByText(anyLine(lines.empty.myFollowing))).toBeVisible()
  await page.getByRole('link', { name: 'Followers' }).click()
  const followBack = page.getByTestId('follow-list').getByRole('button', { name: 'Follow back' })
  await followBack.click()
  await expect(page.getByTestId('follow-list').getByRole('button', { name: 'Following' })).toBeVisible()
  await page.getByRole('link', { name: 'Following' }).click()
  await expect(page).toHaveURL(/\/profile\/following$/)
  await expect(page.getByTestId('follow-list')).toContainText('@arjun_pages')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/follows.png` })
})

test('appearance: pick dark, it sticks to the profile, then back to the device', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/profile/edit')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect
    .poll(async () => (await admin!.from('profiles').select('theme').eq('id', userId).single()).data?.theme)
    .toBe('dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('radio', { name: 'Match device' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('dark mode switch on the profile', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/profile')
  const sw = page.getByRole('switch', { name: 'Dark mode' })
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await sw.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  await sw.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
