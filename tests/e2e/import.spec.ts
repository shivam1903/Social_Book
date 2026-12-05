import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('import from a reel screenshot: books found, fit shown, added with source video', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000)
  // Make a fake "reel" screenshot listing books.
  const art = await browser.newPage({ viewport: { width: 400, height: 700 } })
  await art.setContent(`<body style="margin:0;background:linear-gradient(#3b0764,#9d174d);color:white;font:bold 26px sans-serif;padding:40px">
    <p style="font-size:20px;opacity:.8">@bookish.reels</p>
    <h1 style="font-size:34px">3 books you NEED to read 📚</h1>
    <p>1. The Hobbit<br><span style="font-size:18px">J.R.R. Tolkien</span></p>
    <p>2. Dune<br><span style="font-size:18px">Frank Herbert</span></p>
    <p>3. Pride and Prejudice<br><span style="font-size:18px">Jane Austen</span></p></body>`)
  const png = await art.screenshot()
  await art.close()

  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  try {
    await page.goto('/import')
    await page.getByRole('tab', { name: /Screenshot/ }).click()
    await page
      .getByLabel('Screenshot')
      .setInputFiles({ name: 'reel.png', mimeType: 'image/png', buffer: png })
    await page.getByRole('button', { name: 'Find books' }).click()
    const items = page.getByTestId('import-item')
    await expect(items).toHaveCount(3, { timeout: 90_000 })
    await expect(page.getByLabel('Books found')).toContainText('Dune')
    await expect(items.first()).toContainText(/%|Fit unknown/)

    // Select all three and add.
    for (const box of await page.getByRole('checkbox').all()) await box.check()
    await page.getByRole('button', { name: /Add 3 to Want to read/ }).click()
    await expect(page.getByRole('status')).toContainText('Added 3 books')

    const { data: shelf } = await admin!.from('user_books').select('status,source').eq('user_id', userId)
    expect(shelf).toHaveLength(3)
    expect(shelf!.every((s) => s.status === 'want' && s.source === 'video')).toBe(true)

    // Book page links back to the import.
    await page.goto('/shelves')
    await page.getByRole('tab', { name: /Want to read/ }).click()
    await page.getByRole('link', { name: /Dune/ }).first().click()
    await expect(page.getByText(/Added from a screenshot/)).toBeVisible()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})

test('Instagram link shows screenshot/caption guidance instead of an error', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  try {
    await page.goto('/import')
    await page.getByLabel('Video link').fill('https://www.instagram.com/reel/Cabc123/')
    await expect(page.getByRole('note')).toContainText("Instagram doesn't let apps read videos")
    await expect(page.getByRole('button', { name: 'Find books' })).toBeDisabled()
  } finally {
    await admin!.auth.admin.deleteUser(userId)
  }
})
