import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('recommend a book to a mutual friend: shelf chip, badge, sender status', async ({
  browser,
  baseURL,
}) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()
  const aId = await signInNewUser(pageA, baseURL!)
  const bId = await signInNewUser(pageB, baseURL!)
  await markOnboarded(aId)
  await markOnboarded(bId)
  await admin!.from('profiles').update({ display_name: 'Ana' }).eq('id', aId)
  await admin!.from('profiles').update({ display_name: 'Ben' }).eq('id', bId)
  await admin!.from('follows').insert([
    { follower_id: aId, followee_id: bId },
    { follower_id: bId, followee_id: aId },
  ])
  const { data: book } = await admin!
    .from('books')
    .select('id,title')
    .not('cover_url', 'is', null)
    .limit(1)
    .single()
  try {
    await pageA.goto(`/book/${book!.id}`)
    await pageA.getByRole('button', { name: 'Recommend to a friend' }).click()
    await pageA.getByRole('checkbox', { name: 'Ben' }).click()
    await pageA.getByLabel('Note').fill('trust me on this one')
    await pageA.getByRole('button', { name: 'Send to 1 friend' }).click()
    await expect(pageA.getByRole('status')).toContainText('Sent to 1 friend')

    // Ben: badge, Want to read shelf with chip.
    await pageB.goto('/shelves')
    // The recommendation plus A following B.
    await expect(pageB.getByRole('link', { name: 'Notifications, 2 new' })).toBeVisible()
    await pageB.getByRole('tab', { name: /Want to read/ }).click()
    await expect(pageB.getByText('from Ana')).toBeVisible()
    await expect(pageB.getByText('“trust me on this one”')).toBeVisible()

    // Ben: For you > Friends lists it with Ana's note; opening it clears the bell.
    await pageB.goto('/for-you')
    await pageB.getByRole('tab', { name: /Friends/ }).click()
    const rec = pageB.getByTestId('received-rec')
    await expect(rec).toHaveCount(1)
    await expect(rec).toContainText('Ana')
    await expect(rec).toContainText(book!.title)
    await expect(rec).toContainText('trust me on this one')
    await expect(rec).toContainText('On Want to read')
    await expect(pageB.getByRole('link', { name: 'Notifications' })).toBeVisible()
    await pageB.goto('/shelves')
    await pageB.getByRole('tab', { name: /Want to read/ }).click()

    // Ben starts reading it; Ana's sent list updates.
    await pageB.getByRole('link', { name: book!.title }).first().click()
    const saved = pageB.waitForResponse(
      (r) => r.url().includes('user_books') && r.request().method() === 'PATCH',
    )
    await pageB.getByRole('button', { name: 'Shelf options' }).click()
    await pageB.getByRole('radio', { name: /^Reading/ }).click()
    await saved

    await pageA.goto('/profile/sent')
    await expect(pageA.getByTestId('sent-rec').first()).toContainText('Reading now')
    // The recommended post appears in Ana's feed.
    await pageA.goto('/')
    await expect(pageA.getByTestId('post').first()).toContainText(
      /passing around|can’t stop talking about|thinks you should read|pressing a copy|shouting from the stacks/,
    )
  } finally {
    await admin!.auth.admin.deleteUser(aId)
    await admin!.auth.admin.deleteUser(bId)
    await ctxA.close()
    await ctxB.close()
  }
})
