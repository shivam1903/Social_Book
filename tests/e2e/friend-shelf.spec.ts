import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test("a friend's profile shows what they're reading and their shelves, only once you follow", async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  // A second reader with a book on each shelf.
  const email = `test-e2e-${Date.now()}-friend@example.com`
  const { data: created } = await admin!.auth.admin.createUser({ email, email_confirm: true })
  const friendId = created.user!.id
  const username = `e2e_f${Date.now().toString(36)}`
  await markOnboarded(friendId, username)
  const { data: books } = await admin!
    .from('books')
    .select('id,title')
    .is('dup_of', null)
    .eq('junk', false)
    .not('cover_url', 'is', null)
    .order('popularity', { ascending: false })
    .limit(3)
  const [reading, read, want] = books!
  await admin!.from('user_books').insert([
    { user_id: friendId, book_id: reading.id, status: 'reading' },
    { user_id: friendId, book_id: read.id, status: 'read', rating: 4 },
    { user_id: friendId, book_id: want.id, status: 'want' },
  ])
  try {
    await page.goto(`/u/${username}`)
    await expect(page.getByText(/Follow E2E to see what they’re reading/)).toBeVisible()
    await expect(page.getByTestId('friend-reading')).toHaveCount(0)

    await page.getByRole('button', { name: 'Follow', exact: true }).click()
    await expect(page.getByTestId('friend-reading')).toContainText(reading.title)
    await expect(page.getByTestId('friend-shelf')).toContainText(read.title)
    await expect(page.getByLabel('Rated 4 out of 5')).toBeVisible()
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/friend.png` })
    await page.getByRole('tab', { name: /Want to read/ }).click()
    await expect(page.getByTestId('friend-shelf')).toContainText(want.title)
  } finally {
    await admin!.auth.admin.deleteUser(friendId)
  }
})
