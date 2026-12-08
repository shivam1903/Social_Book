// Finds books mentioned in a YouTube Short, a screenshot, or pasted text,
// matches them to the catalogue and scores fit against the user's taste.
// POST {youtubeUrl, deep?} | {imageBase64, mimeType, ocrHint?, mode?: 'shelf'} | {text}
// mode 'shelf' reads a photo of the user's own books (covers or spines) to add past reads.
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import { logMiss } from '../_shared/misses.ts'
import { searchByTitleAuthor } from '../_shared/openlibrary.ts'
import { cosine, fitPercent, titleKey } from '../_shared/ranking.ts'
import { youtubeId, youtubeText } from '../_shared/youtube.ts'

const DAILY_LIMIT = 20

type Found = { title: string; author?: string; confidence?: number }

const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      author: { type: 'STRING' },
      confidence: { type: 'NUMBER' },
    },
    required: ['title'],
  },
}

const INSTRUCTIONS =
  'List every book that is recommended or clearly mentioned. Return the book title and the author if known ' +
  '(guess the well-known author only if you are confident), and a confidence from 0 to 1. ' +
  'Skip the creator, channel names, songs, films and anything that is not a book. Return [] if there are none.'

const SHELF_INSTRUCTIONS =
  'This photo shows physical books: covers facing the camera, spines on a shelf or in a stack, or a mix. ' +
  'Spine text is often vertical or upside down: read it in any orientation. List every distinct book you can ' +
  'identify, using the title as printed and the author if printed (or if you are sure who wrote it). For a ' +
  "volume in a series give that volume's own title, not only the series name. Give a confidence from 0 to 1, " +
  'and leave out spines you cannot read. Return [] if there are no books.'

const parseVec = (v: string | null) => (v ? (JSON.parse(v) as number[]) : null)

function authorMatches(guess: string | undefined, authors: string[]): boolean {
  if (!guess) return true
  const last = guess.toLowerCase().split(/\s+/).pop() ?? ''
  return authors.some((a) => a.toLowerCase().includes(last))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { data: auth } = await userClient(req).auth.getUser()
  const uid = auth.user?.id
  if (!uid) return json({ error: 'Your session ended. Sign in again to keep reading.' }, 401)
  const db = serviceClient()
  const body = await req.json().catch(() => ({}))

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { count } = await db
    .from('imports')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', uid)
    .gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) {
    return json(
      { error: `That’s ${DAILY_LIMIT} imports today, a whole reading list! Come back tomorrow for more.` },
      429,
    )
  }
  if (!geminiConfigured()) return json({ error: 'Import is not set up yet (missing Gemini key).' }, 503)

  const kind = body.youtubeUrl
    ? 'youtube'
    : body.imageBase64
      ? body.mode === 'shelf'
        ? 'shelf'
        : 'screenshot'
      : 'caption'
  const maxItems = kind === 'shelf' ? 40 : 12
  const { data: imp, error: impErr } = await db
    .from('imports')
    .insert({ user_id: uid, kind, url: body.youtubeUrl ?? null, raw_text: body.text?.slice(0, 5000) ?? null })
    .select('id')
    .single()
  if (impErr) return json({ error: impErr.message }, 500)

  try {
    let found: Found[] = []
    let note: string | null = null

    if (kind === 'youtube') {
      const id = youtubeId(body.youtubeUrl)
      if (!id) throw new Error('That does not look like a YouTube link.')
      const url = `https://www.youtube.com/watch?v=${id}`
      if (!body.deep) {
        const v = await youtubeText(id)
        const text = `Video title: ${v.title}\nDescription:\n${v.description}`.slice(0, 8000)
        await db.from('imports').update({ raw_text: text }).eq('id', imp.id)
        found = await geminiJson<Found[]>([{ text: `${INSTRUCTIONS}\n\n${text}` }], SCHEMA)
        if (!found.length) note = 'No books in the title or description. Try "Scan the video".'
      } else {
        // Optional deep mode: Gemini watches the public video.
        found = await geminiJson<Found[]>(
          [{ file_data: { file_uri: url } }, { text: INSTRUCTIONS }],
          SCHEMA,
          90_000,
        )
      }
    } else if (kind === 'shelf') {
      found = await geminiJson<Found[]>(
        [
          { inline_data: { mime_type: body.mimeType ?? 'image/jpeg', data: body.imageBase64 } },
          { text: SHELF_INSTRUCTIONS },
        ],
        SCHEMA,
        60_000,
      )
      if (!found.length) note = 'No books found. Try a closer, brighter photo with the titles readable.'
    } else if (kind === 'screenshot') {
      const parts = [
        { inline_data: { mime_type: body.mimeType ?? 'image/jpeg', data: body.imageBase64 } },
        {
          text:
            `${INSTRUCTIONS} Read titles from text and from visible book covers.` +
            (body.ocrHint
              ? `\nOCR text from the image (may be noisy): ${String(body.ocrHint).slice(0, 2000)}`
              : ''),
        },
      ]
      found = await geminiJson<Found[]>(parts, SCHEMA, 45_000)
    } else {
      const text = String(body.text ?? '').slice(0, 5000)
      if (!text.trim()) throw new Error('Paste some text first.')
      found = await geminiJson<Found[]>([{ text: `${INSTRUCTIONS}\n\n${text}` }], SCHEMA)
    }

    // De-duplicate guesses, keep the most confident ones.
    const seen = new Set<string>()
    found = found
      .filter((f) => f.title?.trim())
      .sort((a, b) => (b.confidence ?? 0.5) - (a.confidence ?? 0.5))
      .filter((f) => {
        const k = titleKey(f.title)
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .slice(0, maxItems)

    const { data: profile } = await db.from('profiles').select('taste_vector').eq('id', uid).single()
    const taste = parseVec(profile?.taste_vector ?? null)

    // Match guesses to books, a few at a time (Open Library is slow; shelf photos can hold dozens).
    const match = async (f: Found) => {
      let book: Record<string, unknown> | null = null
      const { data: local } = await db
        .rpc('search_books', { p_query: f.title, p_limit: 5 })
        .select(BOOK_COLUMNS + ',embedding')
      book =
        (local ?? []).find(
          (b: { title: string; authors: string[] }) =>
            titleKey(b.title) === titleKey(f.title) && authorMatches(f.author, b.authors),
        ) ?? null
      if (!book) {
        try {
          const remote = await searchByTitleAuthor(f.title, f.author, 5)
          const byAuthor = remote.filter((r) => authorMatches(f.author, r.authors))
          // Prefer the exact title (not "... Graphic Novel" or a study guide), then the first hit.
          const pick =
            byAuthor.find((r) => titleKey(r.title) === titleKey(f.title)) ?? byAuthor[0] ?? remote[0]
          if (pick) {
            // Past reads from a photo don't need a fit score, so skip embedding (CPU budget).
            const [saved] = await upsertBooks(db, [pick], kind === 'shelf' ? 0 : 1)
            if (saved) {
              const { data } = await db
                .from('books')
                .select(BOOK_COLUMNS + ',embedding')
                .eq('id', saved.id)
                .single()
              book = data
            }
          }
        } catch (e) {
          console.error('open library lookup failed', f.title, e)
        }
      }
      // Only the title and author read from the video or photo, never who imported it.
      if (!book && (f.confidence ?? 0.5) >= 0.5) await logMiss(db, 'import', f.title, f.author, 'unmatched')
      const emb = parseVec((book?.embedding as string) ?? null)
      const fit = taste && emb ? fitPercent(cosine(taste, emb)) : null
      return {
        import_id: imp.id,
        title_guess: f.title.slice(0, 300),
        author_guess: f.author?.slice(0, 200) ?? null,
        confidence: f.confidence ?? null,
        book_id: (book?.id as string) ?? null,
        fit_score: fit,
      }
    }
    const items = []
    for (let i = 0; i < found.length; i += 4)
      items.push(...(await Promise.all(found.slice(i, i + 4).map(match))))
    // The same book can come back for two guesses (e.g. a cover and a spine).
    const seenBook = new Set<string>()
    const unique = items.filter(
      (it) => !it.book_id || (!seenBook.has(it.book_id) && seenBook.add(it.book_id)),
    )
    const { data: saved, error } = unique.length
      ? await db
          .from('import_items')
          .insert(unique)
          .select('*, book:books(' + BOOK_COLUMNS + ')')
      : { data: [], error: null }
    if (error) throw error
    await db.from('imports').update({ status: 'done' }).eq('id', imp.id)
    return json({ import_id: imp.id, items: saved, note })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'failed'
    console.error(err)
    await db
      .from('imports')
      .update({ status: 'failed', error: message.slice(0, 500) })
      .eq('id', imp.id)
    return json({ import_id: imp.id, error: message }, 500)
  }
})
