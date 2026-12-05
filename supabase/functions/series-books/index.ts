// POST {name} -> the books in a named series, in order, matched to the catalogue.
// Gemini lists the volumes (public knowledge only; nothing about the user is sent),
// Open Library supplies the book records, and the result is cached in series_cache.
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import { searchByTitleAuthor, searchPool, type CatalogBook } from '../_shared/openlibrary.ts'
import { titleKey } from '../_shared/ranking.ts'

const MAX_BOOKS = 60

type Listed = {
  found: boolean
  series: string
  author?: string
  catalog_author?: string
  books: { position: number; title: string }[]
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    series: { type: 'STRING' },
    author: { type: 'STRING' },
    catalog_author: { type: 'STRING' },
    books: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { position: { type: 'NUMBER' }, title: { type: 'STRING' } },
        required: ['position', 'title'],
      },
    },
  },
  required: ['found', 'series', 'books'],
}

const prompt = (name: string) =>
  `The user typed the name of a book series: "${name}".\n` +
  'Identify the best-known book series with that name. Return its full name, the author as credited on the ' +
  `covers, and the books of the main series in reading order (at most ${MAX_BOOKS}), each with its position ` +
  'and its English title exactly as published. If the credited author is a pen name or a character, put the ' +
  'real author used by library catalogues in catalog_author. Leave out companion books, box sets and graphic-novel ' +
  'adaptations. Only list books you are sure exist. If no book series matches, return found=false and no books.'

const keyOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { data: auth } = await userClient(req).auth.getUser()
  if (!auth.user) return json({ error: 'not signed in' }, 401)
  const body = await req.json().catch(() => ({}))
  const name = String(body.name ?? '')
    .trim()
    .slice(0, 100)
  if (name.length < 2) return json({ error: 'Type a series name.' }, 400)
  const db = serviceClient()

  try {
    const key = keyOf(name)
    let { data: cached } = await db.from('series_cache').select('*').eq('key', key).maybeSingle()

    if (!cached) {
      if (!geminiConfigured())
        return json({ error: 'Series lookup is not set up yet (missing Gemini key).' }, 503)
      const listed = await geminiJson<Listed>([{ text: prompt(name) }], SCHEMA, 40_000)
      if (!listed.found || !listed.books?.length) return json({ series: null, books: [] })

      // A second name for the same series (e.g. "hp" vs "harry potter") reuses the first lookup.
      const canonical = keyOf(listed.series)
      const { data: same } = await db.from('series_cache').select('*').eq('key', canonical).maybeSingle()
      if (same) {
        cached = same
        await db.from('series_cache').upsert({ ...same, key, created_at: undefined })
      } else {
        const books = listed.books
          .filter((b) => b.title?.trim())
          .sort((a, b) => a.position - b.position)
          .slice(0, MAX_BOOKS)
        // One broad search for the series name pulls in most volumes at once, including editions
        // titled "Series #3: Title" and pen-name credits (Geronimo Stilton is by Elisabetta Dami).
        const norm = (t: string) =>
          t
            .toLowerCase()
            .replace(/^(the|a|an)\s+/, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
        let pool: CatalogBook[] = []
        try {
          pool = await searchPool(listed.series, 100)
        } catch (e) {
          console.warn('series pool search failed', e)
        }
        const fromPool = (title: string, anyAuthor = false) => {
          const want = norm(title)
          if (want.length < 3) return undefined
          return pool
            .filter((p) => anyAuthor || byPerson(p.authors))
            .filter((p) => {
              const have = norm(p.title)
              return (
                have === want ||
                have.endsWith(` ${want}`) ||
                have.includes(`${want} `) ||
                have.includes(` ${want} `)
              )
            })
            .sort((a, b) => b.popularity - a.popularity)[0]
        }
        const seriesAuthors = new Set<string>(
          [listed.author, listed.catalog_author]
            .filter((a): a is string => Boolean(a))
            .map((a) => a.toLowerCase()),
        )
        const byPerson = (authors: string[]) =>
          authors.some((a) =>
            [...seriesAuthors].some((s) => a.toLowerCase().includes(s.split(/\s+/).pop() ?? s)),
          )

        const match = async (b: { position: number; title: string }) => {
          const { data: local } = await db
            .rpc('search_books', { p_query: b.title, p_limit: 5 })
            .select('id,title,authors')
          let hit = (local ?? []).find(
            (r: { title: string; authors: string[] }) =>
              titleKey(r.title) === titleKey(b.title) && byPerson(r.authors),
          ) as { id: string } | undefined
          let pick: CatalogBook | undefined = hit ? undefined : fromPool(b.title)
          if (!hit && !pick) {
            try {
              const remote = await searchByTitleAuthor(b.title, listed.catalog_author || listed.author, 3)
              pick = remote.find((r) => byPerson(r.authors))
              if (!pick) {
                // Credits vary; accept an exact title by one of the series' authors.
                const loose = await searchByTitleAuthor(b.title, undefined, 5)
                pick = loose.find((r) => titleKey(r.title) === titleKey(b.title) && byPerson(r.authors))
              }
            } catch (e) {
              console.warn('lookup failed', b.title, e)
            }
          }
          if (pick) [hit] = (await upsertBooks(db, [pick], 0)) as { id: string }[]
          return { position: b.position, title: b.title, book_id: hit?.id ?? null }
        }
        // An author credited on several title matches is a series author too (catalogues often
        // credit the real writer, not the pen name on the cover).
        const credits = new Map<string, number>()
        for (const b of books) {
          const a = fromPool(b.title, true)?.authors[0]?.toLowerCase()
          if (a) credits.set(a, (credits.get(a) ?? 0) + 1)
        }
        for (const [a, n] of credits) if (n >= 3) seriesAuthors.add(a)
        const rows = []
        for (let i = 0; i < books.length; i += 4)
          rows.push(...(await Promise.all(books.slice(i, i + 4).map(match))))
        const record = { name: listed.series, author: listed.author ?? null, books: rows }
        // Only cache a decent match; a bad run (Open Library down) should be retried next time.
        const matched = rows.filter((r) => r.book_id).length
        if (matched >= Math.max(1, Math.min(10, rows.length / 3)))
          await db
            .from('series_cache')
            .upsert([{ key: canonical, ...record }, ...(canonical === key ? [] : [{ key, ...record }])])
        cached = { key, ...record }
      }
    }

    const ids = (cached.books as { book_id: string | null }[]).map((b) => b.book_id).filter(Boolean)
    const { data: books } = ids.length
      ? await db.from('books').select(BOOK_COLUMNS).in('id', ids)
      : { data: [] }
    const byId = new Map((books ?? []).map((b) => [b.id, b]))
    return json({
      series: cached.name,
      author: cached.author,
      books: (cached.books as { position: number; title: string; book_id: string | null }[]).map((b) => ({
        position: b.position,
        title: b.title,
        book: b.book_id ? (byId.get(b.book_id) ?? null) : null,
      })),
    })
  } catch (err) {
    console.error(err)
    return json({ error: 'Could not look up that series right now. Try again in a minute.' }, 500)
  }
})
