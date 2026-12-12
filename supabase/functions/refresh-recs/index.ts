// Rebuilds a user's "For you" list (PLAN.md M6). POST {} as the signed-in
// user, or {user_id} with the service-role key. {force:true} skips the
// short rate limit (taste edits and ratings).
import { corsHeaders, json } from '../_shared/cors.ts'
import { serviceClient, userClient } from '../_shared/db.ts'
import { bookText, embed, toPgVector } from '../_shared/embed.ts'
import { geminiConfigured, geminiJson } from '../_shared/gemini.ts'
import { RANKING } from '../_shared/ranking-config.ts'
import {
  cosine,
  dedupeEditions,
  byScore,
  rankWithAuthorCap,
  scoreCandidate,
  progressOf,
  shelfWeight,
  tasteSentence,
  tasteVector,
  templateReason,
  type Candidate,
  type Scored,
  type Vec,
} from '../_shared/ranking.ts'

const parseVec = (v: string | null): Vec | null => (v ? (JSON.parse(v) as Vec) : null)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const body = await req.json().catch(() => ({}))
  const db = serviceClient()

  let uid: string | undefined
  const { data: auth } = await userClient(req).auth.getUser()
  uid = auth.user?.id
  const bearer = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!uid && body.user_id && bearer === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) uid = body.user_id
  if (!uid) return json({ error: 'not signed in' }, 401)

  try {
    const { data: run } = await db.from('rec_runs').select('*').eq('user_id', uid).maybeSingle()
    if (
      run &&
      !body.force &&
      Date.now() - new Date(run.generated_at).getTime() < RANKING.minRefreshSeconds * 1000
    ) {
      return json({ skipped: 'recently refreshed' })
    }

    const [{ data: profile }, { data: shelf }, { data: logs }, { data: recs }, { data: follows }] =
      await Promise.all([
        db.from('profiles').select('genres,moods').eq('id', uid).single(),
        db
          .from('user_books')
          .select(
            'book_id,status,rating,favourite,source,current_page,page_count_override,book:books(id,title,authors,subjects,embedding,page_count)',
          )
          .eq('user_id', uid),
        db.from('reading_logs').select('book_id').eq('user_id', uid),
        db
          .from('friend_recs')
          .select('book_id,status,from_user')
          .eq('to_user', uid)
          .neq('status', 'dismissed'),
        db.from('follows').select('followee_id').eq('follower_id', uid),
      ])
    const genres: string[] = profile?.genres ?? []
    const moods: string[] = profile?.moods ?? []
    const logged = new Set((logs ?? []).map((l) => l.book_id))

    // deno-lint-ignore no-explicit-any
    const shelfRows = (shelf ?? []) as any[]

    // Shelf books added from a big search may not have a vector yet: embed a few per run.
    for (const s of shelfRows.filter((r) => r.book && !r.book.embedding).slice(0, 3)) {
      const vec = await embed(bookText(s.book))
      s.book.embedding = JSON.stringify(vec)
      await db
        .from('books')
        .update({ embedding: toPgVector(vec) })
        .eq('id', s.book.id)
    }
    const items = shelfRows
      .map((s) => ({
        vec: parseVec(s.book?.embedding) ?? [],
        weight: shelfWeight({
          status: s.status,
          rating: s.rating,
          favourite: s.favourite,
          logged: logged.has(s.book_id),
          progress: progressOf(s.current_page, s.page_count_override ?? s.book?.page_count),
        }),
      }))
      .filter((i) => i.vec.length)

    const sentence = tasteSentence(genres, moods)
    if (sentence) items.push({ vec: await embed(sentence), weight: RANKING.tasteSentenceWeight })
    const taste = tasteVector(items)
    if (!taste) {
      await db.from('recommendations').delete().eq('user_id', uid)
      return json({ up_next: [], discover: [], note: 'add some books or genres first' })
    }
    await db
      .from('profiles')
      .update({ taste_vector: toPgVector(taste) })
      .eq('id', uid)

    // Candidates: Discover from the vector index, Up next from Want to read.
    const { data: matches, error: matchErr } = await db.rpc('match_books', {
      p_user: uid,
      p_vector: toPgVector(taste),
      p_limit: RANKING.candidates,
    })
    if (matchErr) throw matchErr

    const recFrom = new Map<string, string>()
    for (const r of recs ?? []) recFrom.set(r.book_id, r.from_user)
    const fromVideo = new Set(shelfRows.filter((s) => s.source === 'video').map((s) => s.book_id))

    const wantRows = shelfRows.filter((s) => s.status === 'want' && s.book?.embedding)
    const discoverCands: Candidate[] = (matches ?? []).map(
      (m: { id: string; title: string; authors: string[]; subjects: string[]; similarity: number }) => ({
        id: m.id,
        title: m.title,
        authors: m.authors,
        subjects: m.subjects,
        similarity: m.similarity,
      }),
    )
    const upNextCands: Candidate[] = wantRows.map((s) => ({
      id: s.book_id,
      title: s.book.title,
      authors: s.book.authors,
      subjects: s.book.subjects,
      similarity: cosine(taste, parseVec(s.book.embedding)!),
      fromFriend: recFrom.has(s.book_id),
      fromVideo: fromVideo.has(s.book_id) || s.source === 'video',
    }))

    // Followees who rated a candidate 4+.
    const followeeIds = (follows ?? []).map((f) => f.followee_id)
    const allIds = [...discoverCands, ...upNextCands].map((c) => c.id)
    const loved = new Map<string, number>()
    if (followeeIds.length && allIds.length) {
      const { data: rated } = await db
        .from('user_books')
        .select('book_id')
        .in('user_id', followeeIds)
        .in('book_id', allIds)
        .gte('rating', 4)
      for (const r of rated ?? []) loved.set(r.book_id, (loved.get(r.book_id) ?? 0) + 1)
    }
    for (const c of [...discoverCands, ...upNextCands]) c.followeesLoved = loved.get(c.id) ?? 0

    // Picks run strictly by % match; Up next (your own want list) keeps every book, with
    // friend and video picks first.
    const discover = rankWithAuthorCap(
      dedupeEditions(byScore(discoverCands.map((c) => scoreCandidate(c, genres)))),
    ).slice(0, 30)
    const upNext = byScore(upNextCands.map((c) => scoreCandidate(c, genres)))

    // Anchors for template reasons: liked shelf books.
    const liked = shelfRows
      .filter((s) => s.book?.embedding && (s.favourite || (s.rating ?? 0) >= 4))
      .map((s) => ({
        title: s.book.title,
        rating: s.rating,
        favourite: s.favourite,
        vec: parseVec(s.book.embedding)!,
      }))
    const embById = new Map<string, Vec>()
    for (const m of matches ?? []) embById.set(m.id, parseVec(m.embedding)!)
    for (const s of wantRows) embById.set(s.book_id, parseVec(s.book.embedding)!)

    const names = new Map<string, string>()
    const senders = [...new Set(recFrom.values())]
    if (senders.length) {
      const { data: people } = await db.from('profiles').select('id,display_name,username').in('id', senders)
      for (const p of people ?? []) names.set(p.id, p.display_name ?? p.username)
    }

    const reasonFor = (c: Scored) => {
      const v = embById.get(c.id)
      let anchor = null as (typeof liked)[number] | null
      let best = -1
      if (v)
        for (const l of liked) {
          const sim = cosine(v, l.vec)
          if (sim > best) [best, anchor] = [sim, l]
        }
      return templateReason(c, anchor, names.get(recFrom.get(c.id) ?? ''))
    }

    // Gemini reasons for the top 10, at most once a day unless the top 10 changed.
    const top = [...upNext.slice(0, 5), ...discover].slice(0, RANKING.reasonsFor)
    const topHash = top.map((t) => t.id).join(',')
    let reasons: Record<string, string> = (run?.reasons as Record<string, string>) ?? {}
    let reasonsAt = run?.reasons_at ?? null
    const stale =
      !reasonsAt || Date.now() - new Date(reasonsAt).getTime() > RANKING.geminiEveryHours * 3600_000
    let geminiUsed = false
    if (
      geminiConfigured() &&
      top.length &&
      (stale || topHash !== run?.top_hash) &&
      !top.every((t) => reasons[t.id])
    ) {
      try {
        const lovedTitles = liked.slice(0, 5).map((l) => l.title)
        const prompt =
          `A reader enjoys these genres: ${genres.join(', ') || 'varied'}; moods: ${moods.join(', ') || 'any'}. ` +
          `Books they loved: ${lovedTitles.join('; ') || 'none listed'}.\n` +
          `For each book below write one friendly reason (max 12 words) why they'd like it. ` +
          `Do not invent plot facts you are unsure of.\n` +
          top.map((t) => `${t.id} | ${t.title} by ${t.authors.slice(0, 2).join(', ')}`).join('\n')
        const out = await geminiJson<{ id: string; reason: string }[]>([{ text: prompt }], {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { id: { type: 'STRING' }, reason: { type: 'STRING' } },
            required: ['id', 'reason'],
          },
        })
        reasons = { ...reasons }
        for (const o of out) if (o.reason && top.some((t) => t.id === o.id)) reasons[o.id] = o.reason.trim()
        reasonsAt = new Date().toISOString()
        geminiUsed = true
      } catch (e) {
        console.error('gemini reasons failed, using templates', e)
      }
    }

    const rows = [
      ...upNext.map((c, i) => ({ c, list: 'up_next', rank: i })),
      ...discover.map((c, i) => ({ c, list: 'discover', rank: i })),
    ].map(({ c, list, rank }) => ({
      user_id: uid,
      book_id: c.id,
      list,
      rank,
      score: c.score,
      fit: c.fit,
      source: c.source,
      reason: reasons[c.id] ?? reasonFor(c),
      generated_at: new Date().toISOString(),
    }))

    await db.from('recommendations').delete().eq('user_id', uid)
    if (rows.length) {
      const { error } = await db.from('recommendations').insert(rows)
      if (error) throw error
    }
    await db.from('rec_runs').upsert({
      user_id: uid,
      generated_at: new Date().toISOString(),
      top_hash: topHash,
      reasons_at: reasonsAt,
      reasons,
    })

    return json({ up_next: upNext.length, discover: discover.length, gemini: geminiUsed })
  } catch (err) {
    console.error(err)
    return json({ error: err instanceof Error ? err.message : 'failed' }, 500)
  }
})
