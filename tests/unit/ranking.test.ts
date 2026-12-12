import { describe, expect, it } from 'vitest'
import { RANKING } from '../../supabase/functions/_shared/ranking-config.ts'
import {
  cosine,
  dedupeEditions,
  sameBookTitle,
  fitPercent,
  rankWithAuthorCap,
  scoreCandidate,
  progressOf,
  shelfWeight,
  tasteSentence,
  tasteVector,
  templateReason,
  type Candidate,
} from '../../supabase/functions/_shared/ranking.ts'

const base = { status: 'read' as const, rating: null, favourite: false, logged: false }

describe('shelf weights', () => {
  it('follows the plan', () => {
    expect(shelfWeight({ ...base, favourite: true })).toBe(2)
    expect(shelfWeight({ ...base, rating: 5 })).toBe(2)
    expect(shelfWeight({ ...base, rating: 4 })).toBe(1)
    expect(shelfWeight({ ...base, rating: 4.5 })).toBe(2)
    expect(shelfWeight({ ...base, rating: 3.5 })).toBe(1)
    expect(shelfWeight({ ...base, status: 'reading' })).toBe(1)
    expect(shelfWeight({ ...base, status: 'want' })).toBe(0.5)
    expect(shelfWeight({ ...base, rating: 1 })).toBe(-1)
    expect(shelfWeight({ ...base, rating: 2, favourite: true })).toBe(-1)
    expect(shelfWeight({ ...base, status: 'dnf' })).toBe(-1)
    expect(shelfWeight({ ...base, status: 'dnf', rating: 3 })).toBe(-1)
    expect(shelfWeight({ ...base, status: 'paused' })).toBe(0.5)
  })
  it('weighs books by how far the bookmark got', () => {
    expect(progressOf(30, 300)).toBeCloseTo(0.1)
    expect(progressOf(30, null)).toBeNull()
    expect(progressOf(400, 300)).toBe(1)
    // Abandoned early: a paused book barely counts, a dropped one still pushes away.
    expect(shelfWeight({ ...base, status: 'paused', progress: 0.1 })).toBe(0)
    expect(shelfWeight({ ...base, status: 'paused', progress: 0.4 })).toBe(0.5)
    expect(shelfWeight({ ...base, status: 'dnf', progress: 0.05 })).toBe(-1)
    // Dropped after halfway: a softer no.
    expect(shelfWeight({ ...base, status: 'dnf', progress: 0.7 })).toBe(-0.5)
    // Reading and past halfway: a strong yes.
    expect(shelfWeight({ ...base, status: 'reading', progress: 0.6 })).toBe(1.5)
    expect(shelfWeight({ ...base, status: 'reading', progress: 0.2 })).toBe(1)
    // A rating still wins.
    expect(shelfWeight({ ...base, status: 'reading', rating: 1, progress: 0.9 })).toBe(-1)
  })
})

describe('taste vector', () => {
  it('leans toward liked books and away from disliked ones', () => {
    const fantasy = [1, 0, 0]
    const thriller = [0, 1, 0]
    const v = tasteVector([
      { vec: fantasy, weight: 2 },
      { vec: thriller, weight: -1 },
    ])!
    expect(cosine(v, fantasy)).toBeGreaterThan(0.8)
    expect(cosine(v, thriller)).toBeLessThan(0)
  })
  it('returns null with no signal', () => {
    expect(tasteVector([])).toBeNull()
  })
  it('builds a genres/moods sentence', () => {
    expect(tasteSentence(['Fantasy', 'Thriller'], ['Cozy'])).toBe(
      'I enjoy Fantasy, Thriller. I like cozy reads.',
    )
  })
})

describe('scoring and boosts', () => {
  const c = (over: Partial<Candidate>): Candidate => ({
    id: 'x',
    title: 't',
    authors: ['A'],
    subjects: [],
    similarity: 0.8,
    ...over,
  })
  it('a friend rec beats an equally similar book', () => {
    const plain = scoreCandidate(c({ id: 'p' }), [])
    const rec = scoreCandidate(c({ id: 'r', fromFriend: true }), [])
    expect(rec.score - plain.score).toBeCloseTo(RANKING.boosts.friendRec)
    expect(rec.source).toBe('friend')
  })
  it('video import boost', () => {
    expect(scoreCandidate(c({ fromVideo: true }), []).score).toBeCloseTo(0.9)
  })
  it('genre boost caps at 4 points and shows in the % match', () => {
    const plain = scoreCandidate(c({ similarity: 0.85 }), ['Fantasy'])
    const s = scoreCandidate(c({ similarity: 0.85, subjects: ['Fantasy', 'Horror', 'Poetry'] }), [
      'Fantasy',
      'Horror',
      'Poetry',
    ])
    expect(s.score).toBeCloseTo(0.858)
    expect(s.fit - plain.fit).toBe(4)
  })
  it('followees boost needs two people', () => {
    expect(scoreCandidate(c({ followeesLoved: 1 }), []).score).toBeCloseTo(0.8)
    expect(scoreCandidate(c({ followeesLoved: 2 }), []).score).toBeCloseTo(0.806)
  })
  it('a friend rec ranks first but its % match is its real fit', () => {
    const rec = scoreCandidate(c({ similarity: 0.82, fromFriend: true }), [])
    expect(rec.fit).toBe(fitPercent(0.82))
  })
  it('Picks never put a lower % match above a higher one', () => {
    // Live case: 92% books with a genre hit used to outrank 96% books without one.
    const items = [
      scoreCandidate(c({ id: 'genre', similarity: 0.904, subjects: ['Fantasy'] }), ['Fantasy']),
      scoreCandidate(c({ id: 'close', similarity: 0.912 }), ['Fantasy']),
    ]
    const ranked = rankWithAuthorCap(items)
    expect(ranked.map((r) => r.id)).toEqual(['close', 'genre'])
    for (let i = 1; i < ranked.length; i++) expect(ranked[i].fit).toBeLessThanOrEqual(ranked[i - 1].fit)
  })
  it('leaves out a third book by the same author', () => {
    const items = [0.99, 0.98, 0.97, 0.5].map((s, i) =>
      scoreCandidate(c({ id: `b${i}`, authors: [i < 3 ? 'Same' : 'Other'], similarity: s }), []),
    )
    expect(rankWithAuthorCap(items, 2).map((r) => r.id)).toEqual(['b0', 'b1', 'b3'])
  })
})

describe('fit and reasons', () => {
  it('maps similarity to 0..100', () => {
    expect(fitPercent(0.5)).toBe(0)
    expect(fitPercent(0.99)).toBe(99)
    expect(fitPercent((RANKING.fit.floor + RANKING.fit.ceiling) / 2)).toBe(50)
  })
  it('template reasons', () => {
    const s = scoreCandidate({ id: 'x', title: 'Dune', authors: [], subjects: [], similarity: 0.9 }, [])
    expect(templateReason(s, { title: 'The Martian', rating: 5, favourite: false })).toBe(
      'Similar to The Martian, which you rated 5 stars.',
    )
    expect(templateReason({ ...s, source: 'friend' }, null, 'Priya')).toBe('Priya recommended this for you.')
  })
})

describe('duplicate editions', () => {
  it('drops a second edition of the same title and author', () => {
    const out = dedupeEditions([
      { title: "Alice's Adventures in Wonderland / Through the Looking Glass", authors: ['Lewis Carroll'] },
      { title: "Alice's Adventures in Wonderland", authors: ['Lewis Carroll'] },
      { title: 'Through the Looking-Glass', authors: ['Lewis Carroll'] },
    ])
    expect(out).toHaveLength(2)
  })
})

describe('sameBookTitle', () => {
  it('matches catalogue variants of one title', () => {
    expect(sameBookTitle('Raavan', 'Raavana: Enemy of Aryavarta')).toBe(true)
    expect(sameBookTitle('Ram - Scion of Ikshvaku', 'Scion of Ikshvaku')).toBe(true)
    expect(sameBookTitle('Sita: Warrior of Mithila', 'Sita')).toBe(true)
  })
  it('keeps different books apart', () => {
    expect(sameBookTitle('Dune', 'June')).toBe(false)
    expect(sameBookTitle('War of Lanka', 'War of the Worlds')).toBe(false)
    expect(sameBookTitle('Book One', 'Book Two')).toBe(false)
  })
})
