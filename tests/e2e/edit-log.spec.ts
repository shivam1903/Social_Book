import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'
import { anyLine, lines } from './copyLines.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('edit a log from the feed and the profile, then delete it', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: book } = await admin!
    .from('books')
    .select('id,title')
    .not('cover_url', 'is', null)
    .limit(1)
    .single()
  await admin!.from('user_books').insert({ user_id: userId, book_id: book!.id, status: 'reading' })
  try {
    await page.goto('/log')
    await page.getByLabel('Read up to page', { exact: true }).fill('25')
    await page.getByRole('button', { name: 'Bookmark today' }).click()
    await expect(page.getByRole('status')).toContainText('1-day streak')

    // From the feed: Edit opens that log on Your logs.
    await page.goto('/')
    await page.getByTestId('post').getByRole('link', { name: 'Edit' }).click()
    const editor = page.getByTestId('log-editor')
    await expect(editor).toBeVisible()
    await editor.getByLabel('Up to page').fill('40')
    await editor.getByLabel('Note').fill('Read on the train')
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('my-log')).toContainText('40 pages')

    // From the profile: move it to yesterday.
    await page.goto('/profile')
    await expect(page.getByTestId('my-log')).toContainText('Read on the train')
    await page.getByRole('button', { name: /^Edit log for / }).click()
    const today = await editor.getByLabel('Day').inputValue()
    const y = new Date(`${today}T12:00:00Z`)
    y.setUTCDate(y.getUTCDate() - 1)
    const yesterday = y.toISOString().slice(0, 10)
    await editor.getByLabel('Day').fill(yesterday)
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('my-log')).toBeVisible()
    const { data: logs } = await admin!
      .from('reading_logs')
      .select('log_date,pages,note')
      .eq('user_id', userId)
    expect(logs).toEqual([{ log_date: yesterday, pages: 40, note: 'Read on the train' }])
    const { data: posts } = await admin!.from('posts').select('caption').eq('user_id', userId)
    expect(posts).toEqual([{ caption: 'Read on the train' }])

    // The quote link goes to the quote screen for that book.
    await expect(page.getByTestId('my-log').getByRole('link', { name: 'Quote' })).toHaveAttribute(
      'href',
      `/quote/new?book=${book!.id}`,
    )

    // Delete: the log and its feed post go.
    await page.getByRole('button', { name: /^Edit log for / }).click()
    await editor.getByRole('button', { name: 'Delete' }).click()
    await editor.getByRole('button', { name: 'Delete for good' }).click()
    await expect(page.getByText(anyLine(lines.empty.diary))).toBeVisible()
    const { count } = await admin!
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
    expect(count).toBe(0)
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
