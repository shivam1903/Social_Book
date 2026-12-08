import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('make a list from a book page, add a second book, reorder, rename and delete', async ({
  page,
  baseURL,
}) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  const { data: books } = await admin!.from('books').select('id,title').not('cover_url', 'is', null).limit(2)
  const [a, b] = books!

  await page.goto(`/book/${a.id}`)
  await page.getByRole('button', { name: 'Shelf options' }).click()
  await page.getByRole('button', { name: 'Add to a list' }).click()
  const picker = page.getByRole('dialog', { name: 'Add to a list' })
  await picker.getByLabel('New list name').fill('Rainy day reads')
  await picker.getByRole('button', { name: 'New list' }).click()
  await expect(picker.getByRole('checkbox', { name: /Rainy day reads/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await picker.getByRole('button', { name: 'Close' }).click()

  await page.goto(`/book/${b.id}`)
  await page.getByRole('button', { name: 'Shelf options' }).click()
  await page.getByRole('button', { name: 'Add to a list' }).click()
  await page.getByRole('checkbox', { name: /Rainy day reads/ }).click()
  await expect(page.getByRole('checkbox', { name: /Rainy day reads/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.getByRole('link', { name: 'See all your lists' }).click()

  await expect(page.getByRole('heading', { name: 'Your lists' })).toBeVisible()
  await page.getByRole('link', { name: /Rainy day reads/ }).click()
  const items = page.getByRole('list', { name: 'Books on this list' }).getByRole('listitem')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toContainText(a.title)
  await page.getByRole('button', { name: `Move ${b.title} up` }).click()
  await expect(items.first()).toContainText(b.title)

  await page.getByRole('button', { name: 'Edit list' }).click()
  await page.getByLabel('List name').fill('Rainy Sunday reads')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rainy Sunday reads' })).toBeVisible()
  await page.getByRole('radio', { name: 'Only me' }).click()
  await expect(page.getByRole('radio', { name: 'Only me' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('button', { name: 'Delete list' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL(/\/lists$/)
  await expect(page.getByTestId('empty-state')).toBeVisible()
})
