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

export type ListRequest =
  | { kind: 'genre'; key: string; title: string; sentence: string; patterns: string[] }
  | { kind: 'mood'; key: string; title: string; sentence: string }
  | { kind: 'ask'; key: string; title: string; sentence: string }

/** Turn the request body into a list definition, or null when it is not valid. */
export function parseListRequest(body: Record<string, unknown>): ListRequest | null {
  if (typeof body.genre === 'string' && GENRE_LISTS[body.genre]) {
    const g = GENRE_LISTS[body.genre]
    return {
      kind: 'genre',
      key: `g:${body.genre}`,
      title: body.genre,
      sentence: g.sentence,
      patterns: g.patterns,
    }
  }
  if (typeof body.mood === 'string' && MOOD_LISTS[body.mood])
    return {
      kind: 'mood',
      key: `m:${body.mood}`,
      title: `${body.mood} reads`,
      sentence: MOOD_LISTS[body.mood],
    }
  if (typeof body.ask === 'string') {
    const text = body.ask.replace(/\s+/g, ' ').trim().slice(0, 300)
    if (text.length < 3) return null
    const key = `a:${text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()}`.slice(0, 200)
    return { kind: 'ask', key, title: text, sentence: text }
  }
  return null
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
