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
  },
  /** Weight of the embedded "I enjoy <genres>, <moods>" sentence. */
  tasteSentenceWeight: 1.5,
  boosts: {
    friendRec: 0.15,
    videoImport: 0.1,
    perGenreMatch: 0.05,
    maxGenreBoost: 0.1,
    followeesLoved: 0.05, // two or more people you follow rated it 4+
    followeesLovedMin: 2,
  },
  candidates: 200,
  topN: 20,
  maxPerAuthor: 2, // within the top 20
  reasonsFor: 10,
  /** gte-small cosine similarities sit roughly between 0.7 and 0.95; map that to 0..100. */
  fit: { floor: 0.72, ceiling: 0.92 },
  minRefreshSeconds: 15,
  geminiEveryHours: 24,
} as const
