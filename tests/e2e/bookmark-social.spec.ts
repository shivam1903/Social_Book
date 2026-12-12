import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

test('friends see how far you are, hear about halfway, and you see days to finish', async ({
  page,
  baseURL,
}) => {
  const me = await signInNewUser(page, baseURL!)
  await markOnboarded(me)
  // A friend I follow, reading a book with a known length.
  const email = `test-e2e-friend-${Date.now()}@example.com`
  const { data: created } = await admin!.auth.admin.createUser({ email, email_confirm: true })
  const friend = created.user!.id
  const username = `e2e_f${friend.replace(/-/g, '').slice(0, 10)}`
  await markOnboarded(friend, username)
  await admin!.from('profiles').update({ display_name: 'Alex' }).eq('id', friend)
  await admin!.from('follows').insert({ follower_id: me, followee_id: friend })
  const { data: books } = await admin!
    .from('books')
    .select('id,title,page_count')
    .gte('page_count', 200)
    .lt('page_count', 600)
    .not('cover_url', 'is', null)
    .limit(2)
  const [book, mine] = books!
  try {
    const today = new Date().toISOString().slice(0, 10)
    await admin!
      .from('user_books')
      .insert({ user_id: friend, book_id: book.id, status: 'reading', visibility: 'public' })
    const { data: log } = await admin!
      .from('reading_logs')
      .insert({ user_id: friend, book_id: book.id, pages: 20, log_date: today })
      .select('id')
      .single()
    await admin!.from('posts').insert({ user_id: friend, kind: 'log', book_id: book.id, log_id: log!.id })
    // Crossing halfway (a bookmark move on a book being read) makes a notification.
    const half = Math.ceil(book.page_count / 2)
    await admin!
      .from('user_books')
      .update({ current_page: half })
      .eq('user_id', friend)
      .eq('book_id', book.id)

    // The feed shows the page and percent on the log.
    await page.goto('/')
    const pct = Math.round((20 / book.page_count) * 100)
    await expect(page.getByTestId('post').first()).toContainText(`Page 20 of ${book.page_count}`)
    await expect(page.getByTestId('post').first()).toContainText(`${pct}%`)

    // The bell and the notifications page.
    await page.goto('/notifications')
    await expect(page.getByTestId('progress-notification')).toContainText(
      `Alex is halfway through ${book.title}`,
    )

    // Their shelf shows how far in they are.
    await page.goto(`/u/${username}`)
    await expect(page.getByTestId('friend-progress')).toContainText(
      `${Math.round((half / book.page_count) * 100)}% in`,
    )

    // My own book: two days of 25 pages, 100 pages left => about 4 days.
    await admin!.from('user_books').insert({ user_id: me, book_id: mine.id, status: 'reading' })
    const y = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    await admin!.from('reading_logs').insert([
      { user_id: me, book_id: mine.id, pages: 25, log_date: y },
      { user_id: me, book_id: mine.id, pages: 25, log_date: today },
    ])
    await admin!
      .from('user_books')
      .update({ current_page: mine.page_count - 100 })
      .eq('user_id', me)
      .eq('book_id', mine.id)
    await page.goto(`/log?book=${mine.id}`)
    await expect(page.getByTestId('finish-eta')).toContainText('About 4 days to finish')
    await page.goto(`/book/${mine.id}`)
    await expect(page.getByTestId('finish-eta')).toContainText('About 4 days to finish')
  } finally {
    await admin!.auth.admin.deleteUser(friend)
    await admin!.auth.admin.deleteUser(me)
  }
})
