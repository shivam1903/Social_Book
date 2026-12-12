import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')

const uname = () => `e2e_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`

test('recommend a book from a friend’s profile: from my shelf, then from search', async ({
  browser,
  baseURL,
}) => {
  const ctxA = await browser.newContext({ viewport: { width: 375, height: 812 } })
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()
  const aId = await signInNewUser(pageA, baseURL!)
  const bId = await signInNewUser(pageB, baseURL!)
  const cId = await signInNewUser(await ctxB.newPage(), baseURL!)
  const [aName, bName, cName] = [uname(), uname(), uname()]
  for (const id of [aId, bId, cId]) await markOnboarded(id)
  await admin!.from('profiles').update({ username: aName, display_name: 'Ana' }).eq('id', aId)
  await admin!.from('profiles').update({ username: bName, display_name: 'Ben' }).eq('id', bId)
  await admin!.from('profiles').update({ username: cName, display_name: 'Cal' }).eq('id', cId)
  // Ana and Ben are mutual friends; Ana only follows Cal.
  await admin!.from('follows').insert([
    { follower_id: aId, followee_id: bId },
    { follower_id: bId, followee_id: aId },
    { follower_id: aId, followee_id: cId },
  ])
  const { data: books } = await admin!.from('books').select('id,title').not('cover_url', 'is', null).limit(2)
  const [shelfBook, searchBook] = books!
  await admin!.from('user_books').insert({ user_id: aId, book_id: shelfBook.id, status: 'read' })
  try {
    // Not offered to someone who doesn't follow back.
    await pageA.goto(`/u/${cName}`)
    await expect(pageA.getByRole('heading', { name: 'Cal' })).toBeVisible()
    await expect(pageA.getByRole('button', { name: 'Recommend a book' })).toHaveCount(0)

    // From my shelves, with a note.
    await pageA.goto(`/u/${bName}`)
    await pageA.getByRole('button', { name: 'Recommend a book' }).click()
    const sheet = pageA.getByRole('dialog', { name: 'Recommend a book to Ben' })
    await sheet
      .getByRole('list', { name: 'My shelves' })
      .getByRole('button', { name: shelfBook.title })
      .click()
    await sheet.getByLabel('Note').fill('you will love the ending')
    await sheet.getByRole('button', { name: 'Send to Ben' }).click()
    await expect(pageA.getByRole('status')).toContainText(`Sent “${shelfBook.title}” to Ben`)

    // From search, without a note or a feed post.
    await pageA.getByRole('button', { name: 'Recommend a book' }).click()
    await sheet.getByRole('tab', { name: 'Search' }).click()
    await sheet.getByRole('searchbox', { name: 'Search books' }).fill(searchBook.title.slice(0, 40))
    await sheet
      .getByRole('button', {
        name: new RegExp(searchBook.title.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      })
      .first()
      .click()
    await sheet.getByLabel('Also share to my feed').uncheck()
    await sheet.getByRole('button', { name: 'Send to Ben' }).click()
    await expect(pageA.getByRole('status')).toContainText('to Ben')

    // Ben got both on Want to read, through the usual friend-rec flow.
    const { data: recs } = await admin!
      .from('friend_recs')
      .select('book_id,note')
      .eq('from_user', aId)
      .eq('to_user', bId)
    expect(recs!.map((r) => r.book_id).sort()).toEqual([shelfBook.id, searchBook.id].sort())
    expect(recs!.find((r) => r.book_id === shelfBook.id)!.note).toBe('you will love the ending')
    const { data: shelf } = await admin!.from('user_books').select('book_id,status').eq('user_id', bId)
    expect(
      shelf!
        .filter((s) => s.status === 'want')
        .map((s) => s.book_id)
        .sort(),
    ).toEqual([shelfBook.id, searchBook.id].sort())
  } finally {
    for (const id of [aId, bId, cId]) await admin!.auth.admin.deleteUser(id)
    await ctxA.close()
    await ctxB.close()
  }
})
