// Genre and mood lists for For you: what each preset means to the vector search.
// Pure data and helpers, shared by the rec-lists function and unit tests.

/** Subject patterns (ILIKE) that count as "in this genre", plus a sentence to embed. */
export const GENRE_LISTS: Record<string, { patterns: string[]; sentence: string }> = {
  Fantasy: {
    patterns: ['%fantasy%', '%magic%', '%dragons%'],
    sentence: 'An immersive fantasy novel with magic and an invented world.',
  },
  'Science fiction': {
    patterns: ['%science fiction%', '%sci-fi%', '%space%', '%dystopia%'],
    sentence: 'A science fiction novel full of big ideas about the future, space or technology.',
  },
  Mystery: {
    patterns: ['%mystery%', '%detective%', '%crime%'],
    sentence: 'A clever mystery novel with a detective and a puzzle to solve.',
  },
  Thriller: {
    patterns: ['%thriller%', '%suspense%'],
    sentence: 'A tense, fast-paced thriller you cannot put down.',
  },
  Romance: {
    patterns: ['%romance%', '%love stories%'],
    sentence: 'A romance novel with a love story at its heart.',
  },
  'Historical fiction': {
    patterns: ['%historical fiction%', '%history, fiction%'],
    sentence: 'Historical fiction that brings a past era to life.',
  },
  'Literary fiction': {
    patterns: ['%literary%', '%fiction, general%', '%psychological fiction%'],
    sentence: 'Beautifully written literary fiction about people and their inner lives.',
  },
  Horror: {
    patterns: ['%horror%', '%ghost%', '%supernatural%'],
    sentence: 'A frightening horror novel with dread and the supernatural.',
  },
  'Young adult': {
    patterns: ['%young adult%', '%juvenile fiction%', '%teen%'],
    sentence: 'A young adult novel about growing up, friendship and first adventures.',
  },
  Classics: { patterns: ['%classic%'], sentence: 'A classic novel that has been loved for generations.' },
  Biography: { patterns: ['%biography%'], sentence: 'A biography of a remarkable life.' },
  Memoir: {
    patterns: ['%memoir%', '%autobiography%'],
    sentence: 'A memoir told in the first person about a life lived.',
  },
  History: {
    patterns: ['history%', '%world history%', '%military history%'],
    sentence: 'Narrative non-fiction history that explains how the past shaped today.',
  },
  Science: {
    patterns: ['%science%', '%physics%', '%biology%', '%evolution%'],
    sentence: 'Popular science that explains how the world works.',
  },
  'Self-help': {
    patterns: ['%self-help%', '%self-actualization%', '%success%', '%habits%'],
    sentence: 'A practical self-help book for building better habits and a better life.',
  },
  Business: {
    patterns: ['%business%', '%management%', '%economics%', '%entrepreneur%'],
    sentence: 'A business book about companies, money, leadership and strategy.',
  },
  Philosophy: {
    patterns: ['%philosophy%', '%ethics%', '%stoic%'],
    sentence: 'A thought-provoking philosophy book about how to live and what is true.',
  },
  Poetry: { patterns: ['%poetry%', '%poems%'], sentence: 'A collection of poetry.' },
  'Graphic novels': {
    patterns: ['%graphic novel%', '%comic%', '%manga%'],
    sentence: 'A graphic novel told in pictures and panels.',
  },
  Humor: {
    patterns: ['%humor%', '%humour%', '%comic fiction%'],
    sentence: 'A funny book that makes you laugh out loud.',
  },
}

export const MOOD_LISTS: Record<string, string> = {
  Cozy: 'A cozy, warm and comforting book, like a blanket and a cup of tea.',
  Dark: 'A dark, haunting and intense book about the shadows in people.',
  Funny: 'A funny, witty book full of humour that makes you laugh.',
  'Fast-paced': 'A fast-paced page-turner with short chapters and constant action.',
  Literary: 'Lyrical, beautifully written literary prose worth savouring.',
  Hopeful: 'An uplifting, hopeful and heart-warming story that leaves you happy.',
  Emotional: 'A deeply emotional, moving story that might make you cry.',
  'Mind-bending': 'A mind-bending book with twists, puzzles and ideas that change how you see things.',
  Adventurous: 'A sweeping adventure with journeys, quests and daring escapes.',
  Reflective: 'A quiet, reflective and thoughtful book about life and meaning.',
}

/** What the reader picked: any number of genres and moods, plus their own words. */
export type ListPicks = { genres: string[]; moods: string[]; ask: string }

type Base = { key: string; title: string; sentence: string; picks: ListPicks }
export type ListRequest =
  | (Base & { kind: 'genre'; patterns: string[] })
  | (Base & { kind: 'mood' })
  | (Base & { kind: 'ask' })
  | (Base & { kind: 'mix'; patterns: string[] | null })

export const MAX_PICKS = 3

const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string')

const textKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const joinAnd = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`

/**
 * Turn the request body into a list definition, or null when it is not valid.
 * Accepts {genre}, {mood}, {ask} or any mix of {genres: [], moods: [], ask}.
 */
export function parseListRequest(body: Record<string, unknown>): ListRequest | null {
  const order = (all: string[], picked: string[]) => all.filter((x) => picked.includes(x)).slice(0, MAX_PICKS)
  const genres = order(Object.keys(GENRE_LISTS), [...strings(body.genres), ...strings(body.genre)])
  const moods = order(Object.keys(MOOD_LISTS), [...strings(body.moods), ...strings(body.mood)])
  const ask = typeof body.ask === 'string' ? body.ask.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
  if (ask && ask.length < 3 && !genres.length && !moods.length) return null
  const text = ask.length >= 3 ? ask : ''
  const picks = { genres, moods, ask: text }

  if (genres.length === 1 && !moods.length && !text) {
    const g = GENRE_LISTS[genres[0]]
    return {
      kind: 'genre',
      key: `g:${genres[0]}`,
      title: genres[0],
      sentence: g.sentence,
      patterns: g.patterns,
      picks,
    }
  }
  if (moods.length === 1 && !genres.length && !text)
    return {
      kind: 'mood',
      key: `m:${moods[0]}`,
      title: `${moods[0]} reads`,
      sentence: MOOD_LISTS[moods[0]],
      picks,
    }
  if (text && !genres.length && !moods.length)
    return { kind: 'ask', key: `a:${textKey(text)}`.slice(0, 200), title: text, sentence: text, picks }
  if (!genres.length && !moods.length) return null

  const sentence = [
    `A ${[joinAnd(moods), joinAnd(genres)].filter(Boolean).join(' ').toLowerCase()} book.`,
    ...moods.map((m) => MOOD_LISTS[m]),
    ...genres.map((g) => GENRE_LISTS[g].sentence),
    text,
  ]
    .filter(Boolean)
    .join(' ')
  return {
    kind: 'mix',
    key: `x:g=${genres.join(',')};m=${moods.join(',')};a=${textKey(text)}`.slice(0, 200),
    title: [joinAnd(moods), joinAnd(genres)].filter(Boolean).join(' ') || 'Your list',
    sentence,
    patterns: genres.length ? genres.flatMap((g) => GENRE_LISTS[g].patterns) : null,
    picks,
  }
}

/**
 * Blend of how well a book fits the request and how well it fits the reader.
 * Popularity is a small tie-breaker so well-loved books edge out obscure ones.
 */
export function listScore(requestSim: number, tasteSim: number | null, popularity: number): number {
  const fit = tasteSim === null ? requestSim : 0.6 * requestSim + 0.4 * tasteSim
  return fit + 0.01 * Math.log10(1 + Math.max(0, popularity))
}

/** Put Gemini's own picks among the curated ones: one after every `every` items. */
export function interleave<T>(main: T[], extra: T[], every = 3): T[] {
  const out: T[] = []
  let e = 0
  main.forEach((m, i) => {
    out.push(m)
    if ((i + 1) % every === 0 && e < extra.length) out.push(extra[e++])
  })
  return [...out, ...extra.slice(e)]
}
