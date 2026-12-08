import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('pick moods (three at most) and add a tag, with reader counts', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  // A book nobody has tagged, so the counts start at zero.
  const { data: tagged } = await admin!.from('book_tags').select('book_id')
  const skip = new Set((tagged ?? []).map((t) => t.book_id))
  const { data: books } = await admin!.from('books').select('id').limit(50)
  const book = books!.find((b) => !skip.has(b.id))!
  await admin!.from('user_books').insert({ user_id: userId, book_id: book.id, status: 'reading' })

  await page.goto(`/book/${book.id}`)
  const box = page.getByTestId('book-tags')
  for (const m of ['Cozy', 'Funny', 'Hopeful']) {
    await box.getByRole('button', { name: new RegExp(`^${m},`) }).click()
    await expect(box.getByRole('button', { name: `${m}, 1 reader` })).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(box.getByRole('button', { name: /^Dark,/ })).toBeDisabled()

  await box.getByLabel('Add a tag').fill('#Found Family')
  await box.getByRole('button', { name: 'Add tag' }).click()
  await expect(box.getByRole('button', { name: '#found family, 1 reader' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Unpicking a mood frees a slot.
  await box.getByRole('button', { name: 'Funny, 1 reader' }).click()
  await expect(box.getByRole('button', { name: /^Dark,/ })).toBeEnabled()
})
