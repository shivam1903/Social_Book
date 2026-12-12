import { expect, test, type Page } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

async function setup(page: Page, baseURL: string) {
  const userId = await signInNewUser(page, baseURL)
  await markOnboarded(userId)
  const { data: book } = await admin!
    .from('books')
    .select('id,title,page_count')
    .gt('page_count', 150)
    .lt('page_count', 600)
    .not('cover_url', 'is', null)
    .limit(1)
    .single()
  return { userId, book: book! as { id: string; title: string; page_count: number } }
}

test('fix my bookmark moves it without logging, and the next log counts from there', async ({
  page,
  baseURL,
}) => {
  const { userId, book } = await setup(page, baseURL!)
  await admin!
    .from('user_books')
    .insert({ user_id: userId, book_id: book.id, status: 'reading', current_page: 10 })
  try {
    await page.goto('/log')
    await expect(page.getByTestId('bookmark')).toContainText('page 10')
    await page.getByRole('button', { name: 'Fix my bookmark' }).click()
    await page.getByLabel('Bookmark page').fill('100')
    await page.getByRole('button', { name: 'Move bookmark' }).click()
    await expect(page.getByTestId('bookmark')).toContainText('page 100')
    await page.getByLabel('Page number', { exact: true }).fill('110')
    await expect(page.getByTestId('bookmark-preview')).toContainText('10 pages today')
    const { count } = await admin!
      .from('reading_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
    expect(count).toBe(0)
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('reading a finished book again starts a fresh bookmark', async ({ page, baseURL }) => {
  const { userId, book } = await setup(page, baseURL!)
  await admin!.from('user_books').insert({
    user_id: userId,
    book_id: book.id,
    status: 'read',
    current_page: book.page_count,
    finished_at: '2025-03-20T10:00:00Z',
  })
  try {
    await page.goto(`/book/${book.id}`)
    const saved = page.waitForResponse(
      (r) => r.url().includes('/rest/v1/user_books') && r.request().method() === 'PATCH',
    )
    await page.getByRole('button', { name: 'Read it again' }).click()
    expect((await saved).ok()).toBe(true)
    await page.goto('/log')
    await expect(page.getByLabel('Already read up to page')).toBeVisible()
    await page.getByLabel('Page number', { exact: true }).fill('30')
    await expect(page.getByTestId('bookmark-preview')).toContainText('30 pages today')
    await page.getByRole('button', { name: 'Bookmark today' }).click()
    await expect(page.getByRole('status')).toContainText('Logged 30 pages')
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('a minutes-only first log keeps the "already read up to" field', async ({ page, baseURL }) => {
  const { userId, book } = await setup(page, baseURL!)
  await admin!.from('user_books').insert({ user_id: userId, book_id: book.id, status: 'reading' })
  try {
    await page.goto('/log')
    await page.getByRole('button', { name: 'Min' }).click()
    await page.getByLabel('Minutes read').fill('20')
    await page.getByRole('button', { name: 'Bookmark today' }).click()
    await expect(page.getByRole('status')).toContainText('Logged')
    await page.getByRole('button', { name: 'Page' }).click()
    await expect(page.getByLabel('Already read up to page')).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('reaching the last page from the quote screen asks "Finished it?"', async ({ page, baseURL }) => {
  const { userId, book } = await setup(page, baseURL!)
  await admin!.from('user_books').insert({
    user_id: userId,
    book_id: book.id,
    status: 'reading',
    current_page: book.page_count - 5,
  })
  try {
    await page.goto('/log')
    await page.getByLabel('Page number', { exact: true }).fill(String(book.page_count))
    await page.getByRole('link', { name: /Caught a line/ }).click()
    await page.getByLabel('Quote text (optional)').fill('The end, beautifully.')
    await page.getByRole('button', { name: 'Share quote' }).click()
    await expect(page.getByTestId('finish-prompt')).toBeVisible()
    await page.getByRole('button', { name: 'Mark as read' }).click()
    const wrap = page.getByRole('dialog', { name: /That’s a wrap on/ })
    await expect(wrap).toBeVisible()
    await wrap.getByRole('button', { name: 'Done' }).click()
    await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`))
    const { data: ub } = await admin!
      .from('user_books')
      .select('status')
      .eq('user_id', userId)
      .eq('book_id', book.id)
      .single()
    expect(ub!.status).toBe('read')
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('editing a log up to the last page asks "Finished it?"', async ({ page, baseURL }) => {
  const { userId, book } = await setup(page, baseURL!)
  await admin!.from('user_books').insert({ user_id: userId, book_id: book.id, status: 'reading' })
  const { data: log } = await admin!
    .from('reading_logs')
    .insert({ user_id: userId, book_id: book.id, pages: 40, log_date: new Date().toISOString().slice(0, 10) })
    .select('id')
    .single()
  try {
    await page.goto(`/profile/logs?edit=${log!.id}`)
    const editor = page.getByTestId('log-editor')
    await editor.getByLabel('Up to page').fill(String(book.page_count))
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('finish-prompt')).toBeVisible()
    await page.getByRole('button', { name: 'Not yet' }).click()
    await expect(page.getByTestId('finish-prompt')).toBeHidden()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
