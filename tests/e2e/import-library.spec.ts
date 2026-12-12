import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('import a Goodreads library: shelves, rating, date read, review; unknown books listed', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)

  await page.goto('/add-past')
  await page.getByRole('link', { name: /Coming from Goodreads or StoryGraph/ }).click()
  await expect(page.getByRole('heading', { name: 'Bring your books over' })).toBeVisible()
  await page.getByLabel('Library export').setInputFiles({
    name: 'bad.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('name,email\na,b\n'),
  })
  await expect(page.getByRole('alert')).toContainText('Goodreads or StoryGraph export')
  await page
    .getByLabel('Library export')
    .setInputFiles(fileURLToPath(new URL('./assets/goodreads_library_export.csv', import.meta.url)))
  const summary = page.getByTestId('library-summary')
  await expect(summary).toContainText('Goodreads export: 4 books')
  await expect(summary).toContainText('Read 1')
  await expect(summary).toContainText('Did not finish 1')
  await expect(summary).toContainText('2 star ratings')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/import-summary.png` })
  await summary.getByRole('button', { name: 'Import 4 books' }).click()

  await expect(page.getByText('Every box unpacked.')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId('library-result')).toContainText('Added 3 to your shelves')
  await expect(page.getByTestId('library-missing')).toContainText('Zzqx Notabook Whatsoever')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/import-done.png` })

  // Currently Reading books get asked where you are (sets the bookmark, logs nothing).
  const where = page.getByTestId('where-are-you')
  await expect(where).toContainText('Piranesi')
  await where.getByLabel(/Page you're on in Piranesi/).fill('120')
  await where.getByRole('button', { name: 'Save bookmarks' }).click()
  await expect(page.getByText(/Bookmarks in\./)).toBeVisible()

  const { data: rows } = await admin!
    .from('user_books')
    .select('status,rating,review,read_precision,finished_at,source,current_page,book:books(title)')
    .eq('user_id', userId)
  const by = Object.fromEntries((rows ?? []).map((r) => [(r.book as unknown as { title: string }).title, r]))
  expect(by['The Hunger Games']).toMatchObject({
    status: 'read',
    rating: 5,
    review: 'Could not put it down.',
    read_precision: 'day',
    source: 'import',
  })
  expect(by['The Hunger Games'].finished_at).toContain('2021-03-14')
  expect(by['Piranesi']).toMatchObject({ status: 'reading', rating: 4, current_page: 120 })
  expect(by['The Kite Runner']).toMatchObject({ status: 'want', rating: null })

  // Importing again changes nothing.
  await page.reload()
  await page
    .getByLabel('Library export')
    .setInputFiles(fileURLToPath(new URL('./assets/goodreads_library_export.csv', import.meta.url)))
  await page.getByRole('button', { name: 'Import 4 books' }).click()
  await expect(page.getByTestId('library-result')).toContainText(
    'Added 0 to your shelves, 3 were already there',
    {
      timeout: 90_000,
    },
  )
})
