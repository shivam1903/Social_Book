import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('series badge on a book, the series page, and Next in your series on For you', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  // A checked series with at least three numbered volumes.
  const { data: series } = await admin!
    .from('series')
    .select('id,name')
    .eq('name', 'Alex Rider')
    .eq('verified', true)
    .limit(1)
    .single()
  const { data: vols } = await admin!
    .from('book_series')
    .select('position,book:books(id,title,dup_of)')
    .eq('series_id', series!.id)
    .eq('is_main', true)
    .order('position')
    .limit(3)
  type Vol = { position: number; book: { id: string; title: string; dup_of: string | null } }
  const [first, second] = (vols as unknown as Vol[]).map((v) => ({ ...v, id: v.book.dup_of ?? v.book.id }))
  await admin!.from('user_books').insert({ user_id: userId, book_id: first.id, status: 'read' })

  await page.goto(`/book/${first.id}`)
  const badge = page.getByTestId('series-badge')
  await expect(badge).toContainText(`#1 of`)
  await expect(badge).toContainText('Alex Rider')
  await badge.click()
  await expect(page.getByRole('heading', { name: 'Alex Rider' })).toBeVisible()
  await expect(page.getByTestId('series-book').first()).toContainText('Read')
  await expect(page.getByText(/you’ve read 1/)).toBeVisible()
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/series.png` })

  await page.goto('/for-you')
  const next = page.getByTestId('next-in-series')
  await expect(next).toContainText(second.book.title)
  await expect(next).toContainText('#2 in Alex Rider')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/next.png` })
  await next.getByRole('button', { name: 'Want to read' }).first().click()
  await expect(next.getByText('Added').first()).toBeVisible()
})
