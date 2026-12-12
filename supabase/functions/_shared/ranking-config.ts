// Every ranking knob in one place (PLAN.md, M6 "How the ranking works").
export const RANKING = {
  /** Weights for books on the user's shelves when averaging their embeddings. */
  weights: {
    favourite: 2, // onboarding favourites and 5-star books
    fiveStar: 2,
    fourStar: 1,
    readingOrLogged: 1,
    readUnrated: 1,
    threeStar: 0.5,
    want: 0.5,
    lowRating: -1, // 1 or 2 stars push away
    dnf: -1, // did not finish pushes away too
    paused: 0.5,
    // How far the bookmark got (N4): early give-ups say little, books read far say a lot.
    pausedEarly: 0, // paused before earlyProgress: barely tasted it
    dnfLate: -0.5, // gave up after halfway: a softer "not for me"
    readingFar: 1.5, // reading and past halfway: clearly working for you
  },
  /** Below this share of the book, a pause counts as barely started. */
  earlyProgress: 0.15,
  /** Weight of the embedded "I enjoy <genres>, <moods>" sentence. */
  tasteSentenceWeight: 1.5,
  boosts: {
    friendRec: 0.15,
    videoImport: 0.1,
    // Taste boosts are part of the % match the reader sees (0.01 is 5 points), so keep them
    // small: a big one let a 92% book outrank a 96% one.
    perGenreMatch: 0.004, // 2 points for each of your genres it matches
    maxGenreBoost: 0.008,
    followeesLoved: 0.006, // 3 points when two or more people you follow rated it 4+
    followeesLovedMin: 2,
  },
  candidates: 200,
  maxPerAuthor: 2, // in Picks; more by the same author are left out
  reasonsFor: 10,
  /** gte-small cosine similarities sit roughly between 0.7 and 0.95; map that to 0..100. */
  fit: { floor: 0.72, ceiling: 0.92 },
  minRefreshSeconds: 15,
  geminiEveryHours: 24,
} as const
