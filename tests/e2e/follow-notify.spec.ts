import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('a new follower shows in the bell and on Notifications', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: arjun } = await admin!.from('profiles').select('id').eq('username', 'arjun_pages').single()
  await admin!.from('follows').insert({ follower_id: arjun!.id, followee_id: userId })

  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Notifications, 1 new' })).toBeVisible()
  await page.getByRole('link', { name: 'Notifications, 1 new' }).click()
  const item = page.getByTestId('follow-notification')
  await expect(item).toContainText('started following you')
  await expect(item.getByRole('button', { name: 'Follow back' })).toBeVisible()
  // Opening Notifications marks it seen.
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible()
})
