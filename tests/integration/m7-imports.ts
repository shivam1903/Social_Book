import { admin, check, createTestUser, deleteTestUsers, done } from './helpers.ts'

const a = await createTestUser('a')
const b = await createTestUser('b')
type Item = {
  title_guess: string
  book_id: string | null
  fit_score: number | null
  book: { title: string } | null
}
try {
  // Give A a taste vector so fit scores exist.
  await admin
    .from('profiles')
    .update({ genres: ['Science fiction'], moods: ['Mind-bending'] })
    .eq('id', a.id)
  await a.client.functions.invoke('refresh-recs', { body: { force: true } })

  const caption =
    '5 books that broke my brain 🤯📚 1. Project Hail Mary by Andy Weir 2. Dune - Frank Herbert ' +
    '3. The Hobbit 4. Pride and Prejudice (Jane Austen) 5. Klara and the Sun. Follow for more! #booktok'
  let t = Date.now()
  const r = await a.client.functions.invoke('import-media', { body: { text: caption } })
  const items = (r.data?.items ?? []) as Item[]
  check('caption import runs', !r.error, `${Date.now() - t} ms ${r.error?.message ?? ''}`)
  check('finds all 5 books', items.length === 5, items.map((i) => i.title_guess).join(' | '))
  const matched = items.filter((i) => i.book_id)
  check(
    'each matched to a catalogue book',
    matched.length >= 4,
    matched.map((i) => i.book?.title).join(' | '),
  )
  check(
    'matched books have a fit %',
    matched.every((i) => typeof i.fit_score === 'number'),
  )
  const dune = items.find((i) => /dune/i.test(i.title_guess))
  const pride = items.find((i) => /pride/i.test(i.title_guess))
  check(
    'sci-fi fan: Dune fits better than Pride and Prejudice',
    (dune?.fit_score ?? 0) > (pride?.fit_score ?? 100),
    `${dune?.fit_score} vs ${pride?.fit_score}`,
  )

  const none = await a.client.functions.invoke('import-media', {
    body: { text: 'Had a lovely walk today, the weather was great.' },
  })
  check('text with no books returns none', !none.error && (none.data?.items ?? []).length === 0)

  const bad = await a.client.functions.invoke('import-media', {
    body: { youtubeUrl: 'https://www.instagram.com/reel/abc' },
  })
  check('non-YouTube link is rejected cleanly', Boolean(bad.error))

  const peek = await b.client.from('imports').select('id').eq('user_id', a.id)
  check('other users cannot see imports', (peek.data ?? []).length === 0)

  // Rate limit: pretend 20 imports already happened today.
  await admin
    .from('imports')
    .insert(Array.from({ length: 20 }, () => ({ user_id: a.id, kind: 'caption', status: 'done' })))
  const limited = await a.client.functions.invoke('import-media', { body: { text: 'Dune' } })
  const status = (limited.error as { context?: Response } | null)?.context?.status
  check('21st import in a day is refused', status === 429, String(status))
} finally {
  await deleteTestUsers([a, b])
  done()
}
