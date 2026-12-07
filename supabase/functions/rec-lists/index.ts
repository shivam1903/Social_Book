// POST {genre} | {mood} | {ask: "something cosy for a rainy weekend"} [+ refresh: true]
// -> a curated list for For you. Two stages:
//  1. Retrieval: embed the request, blend it with the reader's taste vector, and pull the
//     nearest catalogue books (genre lists only consider books with matching subjects).
//  2. Curation: Gemini reorders the best 40, writes a reason for each, and adds a few
//     well-known books the catalogue is missing. Without Gemini the vector ranking is used.
// Gemini sees the request, the reader's genres/moods and up to 5 favourite titles: never
// logs, notes or quotes.
import { BOOK_COLUMNS, upsertBooks } from '../_shared/catalog.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { embed, toPgVector } from '../_shared/embed.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import { interleave, listScore, parseListRequest, type ListRequest } from '../_shared/lists.ts'
import { searchByTitleAuthor } from '../_shared/openlibrary.ts'
import { cosine, dedupeEditions, fitPercent, normalize, titleKey, type Vec } from '../_shared/ranking.ts'

const ASKS_PER_DAY = 15
const KEEP_HOURS = { genre: 24, mood: 24, ask: 12, mix: 12 }
const LIST_SIZE = 15
const PER_AUTHOR = 2
const TO_GEMINI = 40
const EXTRA_PICKS = 10

type Item = { book_id: string; reason: string; fit: number | null; by: 'match' | 'gemini' }
type Cand = {
  id: string
  title: string
  authors: string[]
  subjects: string[]
  popularity: number
  similarity: number
  embedding: string
}
type Curated = {
  title: string
  picks: { id: string; reason: string }[]
  extra: { title: string; author: string; reason: string }[]
}

const parseVec = (v: string | null | undefined): Vec | null => (v ? (JSON.parse(v) as Vec) : null)

const CURATE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    picks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'STRING' }, reason: { type: 'STRING' } },
        required: ['id', 'reason'],
      },
    },
    extra: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { title: { type: 'STRING' }, author: { type: 'STRING' }, reason: { type: 'STRING' } },
        required: ['title', 'author', 'reason'],
      },
    },
  },
  required: ['title', 'picks', 'extra'],
}

function curatePrompt(req: ListRequest, genres: string[], moods: string[], loved: string[], cands: Cand[]) {
  const ask =
    req.kind === 'genre'
      ? `a list of the best ${req.title} books for them`
      : req.kind === 'mood'
        ? `a list for when they are in a ${req.title.replace(/ reads$/, '').toLowerCase()} mood (${req.sentence})`
        : req.kind === 'mix'
          ? `one list that fits all of these at once: ` +
            [
              req.picks.genres.length && `genre ${req.picks.genres.join(' or ')}`,
              req.picks.moods.length && `mood ${req.picks.moods.join(' and ').toLowerCase()}`,
              req.picks.ask && `their own words "${req.picks.ask}"`,
            ]
              .filter(Boolean)
              .join('; ') +
            `. Prefer books that match every part, not just one`
          : `a list for this request, in their own words: "${req.sentence}"`
  return (
    `You are a well-read librarian making ${ask}.\n` +
    `The reader usually enjoys: ${genres.join(', ') || 'varied genres'}; moods: ${moods.join(', ') || 'any'}. ` +
    `Books they loved: ${loved.join('; ') || 'none listed yet'}.\n\n` +
    `Candidates from our catalogue (id | title | author | subjects):\n` +
    cands
      .map(
        (c) =>
          `${c.id} | ${c.title} | ${c.authors.slice(0, 2).join(', ')} | ${c.subjects.slice(0, 5).join(', ')}`,
      )
      .join('\n') +
    `\n\nReturn:\n` +
    `- title: a short, warm name for the list (max 5 words).\n` +
    `- picks: up to ${LIST_SIZE} candidates that truly fit the request, best first, using their exact id. ` +
    `Leave out books that do not fit, duplicates, study guides and summaries. ` +
    `Keep it varied: at most ${PER_AUTHOR} books by any one author across picks and extra. ` +
    `Give each a reason of at most 14 words about why this book fits the request. Mention the reader's usual ` +
    `taste only when it really applies; do not repeat the same words in every reason, and do not invent plot facts.\n` +
    `- extra: up to ${EXTRA_PICKS} well-known books that are NOT in the candidates or the loved list but ` +
    `fit the request especially well (more when few candidates fit; aim for 10 or more books in total), ` +
    `using the usual English title, ` +
    `with the author and the same kind of reason. Only real, published books.`
  )
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { data: auth } = await userClient(req).auth.getUser()
  const uid = auth.user?.id
  if (!uid) return json({ error: 'Your session ended. Sign in again to keep reading.' }, 401)
  const body = await req.json().catch(() => ({}))
  const list = parseListRequest(body)
  if (!list) return json({ error: 'Pick a genre or mood, or describe what you want to read.' }, 400)
  const db = serviceClient()

  try {
    const { data: cached } = await db
      .from('rec_lists')
      .select('*')
      .eq('user_id', uid)
      .eq('key', list.key)
      .maybeSingle()
    const fresh =
      cached && Date.now() - new Date(cached.created_at).getTime() < KEEP_HOURS[list.kind] * 3600_000
    if (cached && fresh && !body.refresh) return json(await withBooks(db, cached))

    if (list.kind === 'ask' || list.kind === 'mix') {
      const since = new Date(Date.now() - 86_400_000).toISOString()
      const { count } = await db
        .from('rec_lists')
        .select('key', { count: 'exact', head: true })
        .eq('user_id', uid)
        .in('kind', ['ask', 'mix'])
        .gte('created_at', since)
      if ((count ?? 0) >= ASKS_PER_DAY)
        return json(
          { error: `You can ask for ${ASKS_PER_DAY} new lists a day. Try a genre or mood list.` },
          429,
        )
    }

    const [{ data: profile }, { data: shelf }, { data: follows }] = await Promise.all([
      db.from('profiles').select('genres,moods,taste_vector').eq('id', uid).single(),
      db.from('user_books').select('book_id,rating,favourite,book:books(title,authors)').eq('user_id', uid),
      db.from('follows').select('followee_id').eq('follower_id', uid),
    ])
    const genres: string[] = profile?.genres ?? []
    const moods: string[] = profile?.moods ?? []
    const taste = parseVec(profile?.taste_vector)
    // deno-lint-ignore no-explicit-any
    const shelfRows = (shelf ?? []) as any[]
    const onShelf = new Set(shelfRows.map((s) => s.book_id as string))
    const loved = shelfRows
      .filter((s) => s.book && (s.favourite || (s.rating ?? 0) >= 4))
      .sort((a, b) => Number(b.favourite) - Number(a.favourite) || (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 5)
      .map((s) => `${s.book.title} by ${s.book.authors?.[0] ?? 'unknown'}`)

    // Stage 1: retrieval.
    const requestVec = await embed(list.sentence)
    const w = list.kind === 'ask' || list.kind === 'mix' ? 0.7 : 0.65
    const query = taste ? normalize(requestVec.map((x, i) => w * x + (1 - w) * taste[i])) : requestVec
    const patterns = list.kind === 'genre' || list.kind === 'mix' ? list.patterns : null
    const { data: found, error: matchErr } = await db.rpc('match_books_where', {
      p_user: uid,
      p_vector: toPgVector(query),
      p_patterns: patterns,
      p_limit: 150,
    })
    if (matchErr) throw matchErr
    let cands = (found ?? []) as Cand[]
    // A thin genre in the catalogue: top up with plain nearest neighbours.
    if (patterns && cands.length < 30) {
      const { data: more } = await db.rpc('match_books_where', {
        p_user: uid,
        p_vector: toPgVector(query),
        p_patterns: null,
        p_limit: 80,
      })
      const have = new Set(cands.map((c) => c.id))
      cands = [...cands, ...((more ?? []) as Cand[]).filter((c) => !have.has(c.id))]
    }
    const vecOf = new Map(cands.map((c) => [c.id, parseVec(c.embedding)!]))
    const tasteSim = (id: string) => (taste && vecOf.get(id) ? cosine(taste, vecOf.get(id)!) : null)
    const ranked = dedupeEditions(
      cands
        .map((c) => {
          const v = vecOf.get(c.id)!
          return { ...c, score: listScore(cosine(requestVec, v), tasteSim(c.id), c.popularity) }
        })
        .sort((a, b) => b.score - a.score),
    )
    const fitOf = (id: string) => {
      const t = tasteSim(id)
      return t === null ? null : fitPercent(t)
    }

    // Followees' 4-5 star books get a nudge before curation.
    const followeeIds = (follows ?? []).map((f) => f.followee_id)
    if (followeeIds.length && ranked.length) {
      const { data: rated } = await db
        .from('user_books')
        .select('book_id')
        .in('user_id', followeeIds)
        .in(
          'book_id',
          ranked.slice(0, 80).map((r) => r.id),
        )
        .gte('rating', 4)
      const liked = new Set((rated ?? []).map((r) => r.book_id))
      for (const r of ranked) if (liked.has(r.id)) r.score += 0.03
      ranked.sort((a, b) => b.score - a.score)
    }

    // Stage 2: curation.
    let title = list.kind === 'ask' ? 'Your list' : list.title
    let items: Item[] = []
    let curated = false
    if (geminiConfigured() && ranked.length) {
      try {
        const shortlist = ranked.slice(0, TO_GEMINI)
        const out = await geminiJson<Curated>(
          [{ text: curatePrompt(list, genres, moods, loved, shortlist) }],
          CURATE_SCHEMA,
          45_000,
        )
        const known = new Set(shortlist.map((c) => c.id))
        const seen = new Set<string>()
        // At most PER_AUTHOR books by one author, whatever Gemini returns.
        const perAuthor = new Map<string, number>()
        const authorOk = (a: string | undefined) => {
          const k = (a ?? '').toLowerCase().split(/\s+/).pop() ?? ''
          if (!k) return true
          const n = perAuthor.get(k) ?? 0
          if (n >= PER_AUTHOR) return false
          perAuthor.set(k, n + 1)
          return true
        }
        const authorOf = new Map(shortlist.map((c) => [c.id, c.authors[0]]))
        const picks: Item[] = (out.picks ?? [])
          .filter((p) => known.has(p.id) && !seen.has(p.id) && authorOk(authorOf.get(p.id)) && seen.add(p.id))
          .slice(0, LIST_SIZE)
          .map((p) => ({ book_id: p.id, reason: p.reason.trim(), fit: fitOf(p.id), by: 'match' }))
        const extras = await matchExtras(
          db,
          (out.extra ?? []).filter((e) => authorOk(e.author)),
          new Set([...onShelf, ...seen]),
        )
        if (extras.length && taste) {
          const { data: vecs } = await db
            .from('books')
            .select('id,embedding')
            .in(
              'id',
              extras.map((x) => x.book_id),
            )
          const fitById = new Map(
            (vecs ?? [])
              .filter((v) => v.embedding)
              .map((v) => [v.id, fitPercent(cosine(taste, parseVec(v.embedding)!))]),
          )
          for (const x of extras) x.fit = fitById.get(x.book_id) ?? null
        }
        if (picks.length + extras.length >= 3) {
          items = interleave(picks, extras)
          if ((list.kind === 'ask' || list.kind === 'mix') && out.title?.trim())
            title = out.title.trim().slice(0, 60)
          curated = true
        }
      } catch (e) {
        console.error('gemini curation failed, using the vector ranking', e)
      }
    }
    if (!curated) {
      const why = fallbackReason(list)
      items = ranked
        .slice(0, LIST_SIZE + 5)
        .map((c) => ({ book_id: c.id, reason: why, fit: fitOf(c.id), by: 'match' }))
    }

    const row = {
      user_id: uid,
      key: list.key,
      kind: list.kind,
      title,
      prompt: list.kind === 'ask' ? list.sentence : list.picks.ask || null,
      request: list.picks,
      items,
      curated,
      created_at: new Date().toISOString(),
    }
    const { error } = await db.from('rec_lists').upsert(row)
    if (error) throw error
    return json(await withBooks(db, row))
  } catch (err) {
    console.error(err)
    return json({ error: 'That list is still at the bindery. Try again in a minute.' }, 500)
  }
})

/** Find Gemini's own suggestions in the catalogue or Open Library (a few at a time). */
async function matchExtras(
  // deno-lint-ignore no-explicit-any
  db: any,
  extra: Curated['extra'],
  skip: Set<string>,
): Promise<Item[]> {
  const lastName = (a: string) => a.toLowerCase().split(/\s+/).pop() ?? ''
  const byAuthor = (authors: string[], guess: string) =>
    !guess || authors.some((a) => a.toLowerCase().includes(lastName(guess)))
  const find = async (e: Curated['extra'][number]): Promise<Item | null> => {
    const { data: local } = await db
      .rpc('search_books', { p_query: e.title, p_limit: 5 })
      .select('id,title,authors')
    let hit = ((local ?? []) as { id: string; title: string; authors: string[] }[]).find(
      (b) => titleKey(b.title) === titleKey(e.title) && byAuthor(b.authors, e.author),
    )?.id
    if (!hit) {
      try {
        // Only the exact title: a near miss is usually a spin-off, study guide or picture book.
        const remote = await searchByTitleAuthor(e.title, e.author, 5)
        const pick = remote.find(
          (r) => titleKey(r.title) === titleKey(e.title) && byAuthor(r.authors, e.author),
        )
        if (pick) {
          // One embedding each keeps the CPU budget; it lets later lists rank the book too.
          const [saved] = (await upsertBooks(db, [pick], 1)) as { id: string }[]
          hit = saved?.id
        }
      } catch (err) {
        console.warn('extra lookup failed', e.title, err)
      }
    }
    if (!hit || skip.has(hit)) {
      console.log('extra not used', e.title, e.author, hit ? 'duplicate' : 'no match')
      return null
    }
    skip.add(hit)
    return { book_id: hit, reason: e.reason.trim(), fit: null, by: 'gemini' }
  }
  const out: Item[] = []
  const list = extra.filter((e) => e.title?.trim()).slice(0, EXTRA_PICKS)
  for (let i = 0; i < list.length; i += 4) {
    for (const r of await Promise.all(list.slice(i, i + 4).map(find))) if (r) out.push(r)
  }
  return out
}

// deno-lint-ignore no-explicit-any
async function withBooks(db: any, row: any) {
  const items = row.items as Item[]
  const ids = items.map((i) => i.book_id)
  const { data: books } = ids.length
    ? await db.from('books').select(BOOK_COLUMNS).in('id', ids)
    : { data: [] }
  // deno-lint-ignore no-explicit-any
  const byId = new Map((books ?? []).map((b: any) => [b.id, b]))
  return {
    key: row.key,
    kind: row.kind,
    title: row.title,
    prompt: row.prompt,
    request: row.request ?? null,
    curated: row.curated,
    created_at: row.created_at,
    items: items.filter((i) => byId.has(i.book_id)).map((i) => ({ ...i, book: byId.get(i.book_id) })),
  }
}

function fallbackReason(list: ListRequest): string {
  if (list.kind === 'genre') return `A ${list.title.toLowerCase()} pick close to your taste.`
  if (list.kind === 'mood')
    return `Fits a ${list.title.replace(/ reads$/, '').toLowerCase()} mood and your taste.`
  if (list.kind === 'mix') return `Close to ${list.title.toLowerCase()} and to your taste.`
  return 'Close to what you asked for and to your taste.'
}
