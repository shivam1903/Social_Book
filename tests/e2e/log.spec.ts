import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

/** A noisy 2400x1800 BMP: big and hard to compress, like a phone photo. */
function noisyBmp(w = 2400, h = 1800): Buffer {
  const row = Math.ceil((w * 3) / 4) * 4
  const size = 54 + row * h
  const b = Buffer.alloc(size)
  b.write('BM', 0)
  b.writeUInt32LE(size, 2)
  b.writeUInt32LE(54, 10)
  b.writeUInt32LE(40, 14)
  b.writeInt32LE(w, 18)
  b.writeInt32LE(h, 22)
  b.writeUInt16LE(1, 26)
  b.writeUInt16LE(24, 28)
  b.writeUInt32LE(row * h, 34)
  let seed = 42
  for (let i = 54; i < size; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    b[i] = seed & 0xff
  }
  return b
}

test('log reading in 3 taps, streak shows, quote photo posts', async ({ page, baseURL }) => {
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
    await page.goto('/')
    // Tap 1: Log tab. Tap 2: type pages (book preselected). Tap 3: Save.
    await page.getByRole('link', { name: 'Log', exact: true }).click()
    await page.getByLabel('Pages read').fill('25')
    await page.getByRole('button', { name: 'Bookmark today' }).click()
    await expect(page.getByRole('status')).toContainText('1-day streak')

    // A session from yesterday, logged today: the streak becomes 2 days.
    await page.getByLabel('Pages read').fill('12')
    await page.getByRole('button', { name: 'Yesterday' }).click()
    await page.getByRole('button', { name: /^Bookmark (?!today)/ }).click()
    await expect(page.getByRole('status')).toContainText('2-day streak')

    await page.getByRole('link', { name: 'Profile' }).click()
    await expect(page.getByTestId('current-streak')).toHaveText('2')

    // Tap yesterday in the activity grid to see what was read.
    await page.getByRole('button', { name: /: 12 read$/ }).click()
    const card = page.getByTestId('day-card')
    await expect(card).toContainText(book!.title)
    await expect(card).toContainText('12 pages')

    // Quote photo: a wide strip of text keeps its shape by default; compress under 500 KB, post.
    await page.goto(`/quote/new?book=${book!.id}`)
    await page.getByLabel('Quote photo').setInputFiles({
      name: 'page.bmp',
      mimeType: 'image/bmp',
      buffer: noisyBmp(2400, 400),
    })
    await expect(page.getByRole('button', { name: 'Whole photo' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Use this crop' }).click()
    const sizeText = await page.getByText(/^\d+ KB$/).textContent({ timeout: 30_000 })
    const ratio = await page
      .getByAltText('Cropped quote')
      .evaluate((i: HTMLImageElement) => i.naturalWidth / i.naturalHeight)
    expect(ratio).toBeGreaterThan(5.5)
    expect(Number(sizeText!.replace(' KB', ''))).toBeLessThan(500)
    await page.getByRole('button', { name: 'Share quote' }).click()
    await expect(page).toHaveURL(new RegExp(`${baseURL}/?$`))

    const { data: posts } = await admin!.from('posts').select('kind').eq('user_id', userId)
    expect(posts!.map((p) => p.kind).sort()).toEqual(['log', 'log', 'quote'])
    const { data: quotes } = await admin!.from('quotes').select('image_path').eq('user_id', userId)
    expect(quotes![0].image_path).toMatch(new RegExp(`^${userId}/`))
    await admin!.storage.from('quotes').remove([quotes![0].image_path!])
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('finishing a book shows the wrap screen with confetti', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await admin!
    .from('profiles')
    .update({ yearly_goal: 12, goal_year: new Date().getFullYear() })
    .eq('id', userId)
  const { data: b } = await admin!.from('books').select('id,title').eq('title', 'Piranesi').limit(1).single()
  await admin!.from('user_books').insert({ user_id: userId, book_id: b!.id, status: 'reading' })
  await page.goto('/log')
  await page.getByRole('button', { name: 'Finished it' }).click()
  await page.getByRole('button', { name: 'Mark as read' }).click()
  const wrap = page.getByRole('dialog', { name: /That’s a wrap on Piranesi/ })
  await expect(wrap).toBeVisible()
  await expect(wrap).toContainText('Book 1 of 12')
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/wrap.png` })
  await wrap.getByRole('button', { name: 'Back to the bookmark' }).click()
  await expect(wrap).toBeHidden()
})
