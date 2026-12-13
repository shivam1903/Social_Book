import { expect, test, type Page } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

async function setup(page: Page, baseURL: string, n = 2) {
  const userId = await signInNewUser(page, baseURL)
  await markOnboarded(userId)
  const { data: books } = await admin!
    .from('books')
    .select('id,title,page_count')
    .gt('page_count', 150)
    .lt('page_count', 600)
    .not('cover_url', 'is', null)
    .limit(n)
  return { userId, books: books! as { id: string; title: string; page_count: number }[] }
}

test('Log buttons open the Log screen on that book; the page field hints at the bookmark', async ({
  page,
  baseURL,
}) => {
  const { userId, books } = await setup(page, baseURL!)
  const [a, b] = books
  await admin!.from('user_books').insert([
    { user_id: userId, book_id: a.id, status: 'reading', current_page: 30 },
    { user_id: userId, book_id: b.id, status: 'reading', current_page: 142 },
  ])
  try {
    // Phones keep the home feed clear of the nightstand; % read and Log live on Shelves.
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'On your nightstand' })).toHaveCount(0)
    await page.goto('/shelves?tab=reading')
    await page.getByRole('link', { name: `Log ${b.title}` }).click()
    await expect(page).toHaveURL(new RegExp(`/log\\?book=${b.id}`))
    await expect(page.getByRole('radio', { name: b.title })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByLabel('Page number', { exact: true })).toHaveAttribute(
      'placeholder',
      'Past page 142',
    )

    await page.goto(`/book/${a.id}`)
    await page.getByRole('link', { name: 'Log', exact: true }).click()
    await expect(page.getByRole('radio', { name: a.title })).toHaveAttribute('aria-checked', 'true')

    await page.goto('/shelves?tab=reading')
    await page.getByRole('link', { name: `Log ${a.title}` }).click()
    await expect(page.getByRole('radio', { name: a.title })).toHaveAttribute('aria-checked', 'true')
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('edit pages for your edition; Finished it logs the pages left', async ({ page, baseURL }) => {
  const { userId, books } = await setup(page, baseURL!, 1)
  const [a] = books
  await admin!
    .from('user_books')
    .insert({ user_id: userId, book_id: a.id, status: 'reading', current_page: 50 })
  try {
    await page.goto(`/book/${a.id}`)
    await page.getByRole('button', { name: 'Edit pages' }).click()
    await page.getByLabel('Pages in your copy').fill('100')
    const saved = page.waitForResponse(
      (r) => r.url().includes('/rest/v1/user_books') && r.request().method() === 'PATCH',
    )
    await page.getByRole('button', { name: 'Save pages' }).click()
    expect((await saved).ok()).toBe(true)
    await expect(page.getByTestId('book-progress')).toContainText('Page 50 of 100, 50%')

    await page.goto(`/log?book=${a.id}`)
    await expect(page.getByTestId('bookmark')).toContainText('of 100 (50%)')
    await page.getByRole('button', { name: 'Finished it' }).click()
    await expect(page.getByTestId('finish-prompt')).toContainText('last 50 pages')
    await page.getByRole('button', { name: 'Mark as read' }).click()
    await page
      .getByRole('dialog', { name: /That’s a wrap on/ })
      .getByRole('button', { name: 'Done' })
      .click()
    const { data: logs } = await admin!.from('reading_logs').select('pages,end_page').eq('user_id', userId)
    expect(logs).toEqual([{ pages: 50, end_page: 100 }])
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('paused books show where you stopped; quote page starts at your bookmark', async ({ page, baseURL }) => {
  const { userId, books } = await setup(page, baseURL!)
  const [a, b] = books
  await admin!.from('user_books').insert([
    { user_id: userId, book_id: a.id, status: 'paused', current_page: 77 },
    { user_id: userId, book_id: b.id, status: 'reading', current_page: 61 },
  ])
  try {
    await page.goto('/shelves?tab=paused')
    await expect(page.getByTestId('book-progress')).toContainText('Bookmark left on page 77')
    await page.goto(`/book/${a.id}`)
    await expect(page.getByTestId('book-progress')).toContainText('Bookmark left on page 77')
    await page.goto(`/quote/new?book=${b.id}`)
    await expect(page.getByLabel('Page (optional)')).toHaveValue('61')
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('editing a log previews the pages; a bookmark-only log reads well in the feed', async ({
  page,
  baseURL,
}) => {
  const { userId, books } = await setup(page, baseURL!, 1)
  const [a] = books
  await admin!
    .from('user_books')
    .insert({ user_id: userId, book_id: a.id, status: 'reading', current_page: 20 })
  const today = new Date().toISOString().slice(0, 10)
  const { data: log } = await admin!
    .from('reading_logs')
    .insert({ user_id: userId, book_id: a.id, pages: 10, log_date: today })
    .select('id')
    .single()
  // A log that only moved the bookmark (no pages, no minutes).
  const { data: moved } = await admin!
    .from('reading_logs')
    .insert({ user_id: userId, book_id: a.id, log_date: today, start_page: 30, end_page: 30 })
    .select('id')
    .single()
  await admin!.from('posts').insert({ user_id: userId, kind: 'log', book_id: a.id, log_id: moved!.id })
  try {
    await page.goto(`/profile/logs?edit=${log!.id}`)
    const editor = page.getByTestId('log-editor')
    await editor.getByLabel('Up to page').fill('45')
    await expect(editor.getByTestId('edit-preview')).toContainText('That’s 25 pages')

    await page.goto('/')
    await expect(page.getByText(/bookmark (to|in at) page 30|left off, page 30/)).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
