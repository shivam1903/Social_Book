import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('add a whole series as read in a year, then review one', async ({ page, baseURL }) => {
  const me = await signInNewUser(page, baseURL!)
  await markOnboarded(me)
  await page.goto('/shelves')
  await page.getByRole('link', { name: 'Add past reads' }).click()
  await page.getByRole('tab', { name: 'Series' }).click()
  await page.getByRole('button', { name: 'Harry Potter' }).click()
  await expect(page.getByRole('heading', { name: 'Harry Potter' })).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('7 books picked')).toBeVisible()
  // Haven't read the last one yet.
  await page.getByRole('checkbox', { name: /Deathly Hallows/ }).uncheck()
  await expect(page.getByText('6 books picked')).toBeVisible()

  await page.getByRole('button', { name: 'Next' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to your shelves' })
  await sheet.getByRole('radio', { name: 'A year' }).click()
  await sheet.getByLabel('Year').selectOption('2019')
  await sheet.getByRole('button', { name: 'Add to Read' }).click()
  await expect(page.getByText('Added 6 books.')).toBeVisible()

  const { data: rows } = await admin!
    .from('user_books')
    .select('status,read_precision,started_at,finished_at,source')
    .eq('user_id', me)
  expect(rows).toHaveLength(6)
  for (const r of rows!) {
    expect(r).toMatchObject({ status: 'read', read_precision: 'year', source: 'series' })
    expect(r.started_at!.slice(0, 10)).toBe('2019-01-01')
    expect(r.finished_at!.slice(0, 10)).toBe('2019-12-31')
  }

  await page.getByRole('link', { name: 'Review' }).first().click()
  await page.getByLabel(/Your review/).fill('Loved the train to Hogwarts.')
  await page.getByRole('button', { name: 'Save review' }).click()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible()
  await expect(page.getByText('Read in 2019')).toBeVisible()
  await page.getByRole('button', { name: 'Share to feed' }).click()
  await expect(page.getByRole('button', { name: 'Shared' })).toBeVisible()
  // The shared review shows on the book page too.
  await expect(page.getByTestId('book-reviews')).toContainText('Loved the train to Hogwarts.')
  await page.goto('/')
  await expect(page.getByTestId('post').first()).toContainText('Loved the train to Hogwarts.')

  await page.goto('/shelves?tab=read')
  await expect(page.getByText('Read in 2019').first()).toBeVisible()

  // The same series again: the six already read are marked and can't be picked; only the last
  // one is ticked.
  await page.goto('/add-past')
  await page.getByRole('tab', { name: 'Series' }).click()
  await page.getByRole('button', { name: 'Harry Potter' }).click()
  await expect(page.getByTestId('already-shelved')).toHaveCount(6, { timeout: 90_000 })
  await expect(page.getByTestId('already-shelved').first()).toContainText('Already on your Read shelf')
  await expect(page.getByText('1 book picked')).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(1)
})

test('read books from a shelf photo', async ({ page, baseURL }) => {
  const me = await signInNewUser(page, baseURL!)
  await markOnboarded(me)
  await page.goto('/add-past')
  await page.getByLabel('Book photos').setInputFiles('tests/e2e/assets/shelf-spines.jpg')
  await expect(page.getByText(/Found \d+ books/)).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole('checkbox', { name: /Kite Runner/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /Pride and Prejudice/ })).toBeChecked()
  await page.getByRole('button', { name: 'Next' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to your shelves' })
  await sheet.getByRole('radio', { name: 'Dates' }).click()
  await sheet.getByLabel('Finished').fill('2024-01-10')
  await sheet.getByLabel('Started').fill('2024-02-01')
  await expect(sheet.getByRole('alert')).toContainText('after')
  await sheet.getByLabel('Started').fill('2023-12-01')
  await sheet.getByRole('button', { name: 'Add to Read' }).click()
  await expect(page.getByText(/Added \d+ books\./)).toBeVisible()
  const { data: rows } = await admin!.from('user_books').select('read_precision,source').eq('user_id', me)
  expect(rows!.length).toBeGreaterThanOrEqual(8)
  expect(rows!.every((r) => r.read_precision === 'range' && r.source === 'photo')).toBe(true)
})

test('adding a book that is already on Read again sets its date', async ({ page, baseURL }) => {
  const me = await signInNewUser(page, baseURL!)
  await markOnboarded(me)
  const { data: book } = await admin!
    .from('books')
    .select('id,title')
    .eq('title', 'The Shadow of the Wind')
    .is('dup_of', null)
    .limit(1)
    .single()
  await admin!.from('user_books').insert({ user_id: me, book_id: book!.id, status: 'read' })

  await page.goto('/add-past')
  await page.getByRole('tab', { name: 'Search' }).click()
  await page.getByRole('main').getByLabel('Search books').fill('Shadow of the Wind')
  await page
    .getByRole('listitem')
    .filter({ hasText: book!.title })
    .getByRole('button', { name: 'Pick' })
    .first()
    .click()
  await page.getByRole('button', { name: 'Next' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to your shelves' })
  await sheet.getByRole('radio', { name: 'Dates' }).click()
  await sheet.getByLabel('Finished').fill('2026-11-26')
  await sheet.getByRole('button', { name: 'Add to Read' }).click()
  await expect(page.getByText('Added 1 book.')).toBeVisible()

  await page.goto('/shelves?tab=read')
  await expect(page.getByRole('region', { name: '2026' })).toContainText(book!.title)
  await expect(page.getByText('Read 26 Nov 2026')).toBeVisible()
})
