import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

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
  await page.getByTestId('social-x_handle').getByRole('button', { name: 'Connect' }).click()
  await page.getByLabel('X profile link or username').fill('https://x.com/test_reader')
  await page.getByTestId('social-x_handle').getByRole('button', { name: 'Done' }).click()
  await expect(
    page.getByTestId('social-x_handle').getByRole('link', { name: '@test_reader' }),
  ).toHaveAttribute('href', 'https://x.com/test_reader')
  await page.getByTestId('social-instagram_handle').getByRole('button', { name: 'Connect' }).click()
  await page.getByLabel('Instagram profile link or username').fill('has space')
  await expect(page.getByText('That doesn’t look like a valid Instagram profile.')).toBeVisible()
  await page.getByLabel('Instagram profile link or username').fill('@test.reader')
  await page.getByLabel('Instagram profile link or username').press('Enter')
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
  const { data: me } = await admin!.from('profiles').select('avatar_url').eq('id', userId).single()
  expect(me!.avatar_url).toContain('/avatars/')

  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/profile.png` })
  await page.getByRole('link', { name: /1 follower$/ }).click()
  await expect(page.getByTestId('follow-list')).toContainText('@arjun_pages')
  await page.getByRole('link', { name: 'Following' }).click()
  await expect(page.getByText('You’re not following anyone yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Followers' }).click()
  const followBack = page.getByTestId('follow-list').getByRole('button', { name: 'Follow back' })
  await followBack.click()
  await expect(page.getByTestId('follow-list').getByRole('button', { name: 'Following' })).toBeVisible()
  await page.getByRole('link', { name: 'Following' }).click()
  await expect(page).toHaveURL(/\/profile\/following$/)
  await expect(page.getByTestId('follow-list')).toContainText('@arjun_pages')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/follows.png` })
})
