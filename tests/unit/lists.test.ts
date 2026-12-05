import { describe, expect, it } from 'vitest'
import {
  GENRE_LISTS,
  MOOD_LISTS,
  interleave,
  listScore,
  parseListRequest,
} from '../../supabase/functions/_shared/lists.ts'
import { GENRES, MOODS } from '../../src/features/profile/taste.ts'

describe('list presets', () => {
  it('cover every genre and mood the app offers', () => {
    for (const g of GENRES) expect(GENRE_LISTS[g], g).toBeDefined()
    for (const m of MOODS) expect(MOOD_LISTS[m], m).toBeDefined()
  })
})

describe('parseListRequest', () => {
  it('reads genre, mood and free-text requests', () => {
    expect(parseListRequest({ genre: 'Mystery' })).toMatchObject({ kind: 'genre', key: 'g:Mystery' })
    expect(parseListRequest({ mood: 'Cozy' })).toMatchObject({ kind: 'mood', title: 'Cozy reads' })
    expect(parseListRequest({ ask: '  Something   LIGHT! ' })).toMatchObject({
      kind: 'ask',
      key: 'a:something light',
      sentence: 'Something LIGHT!',
    })
  })
  it('combines several genres, moods and words into one mixed list', () => {
    const r = parseListRequest({
      genres: ['Mystery', 'Fantasy', 'Cookbooks'],
      moods: ['Cozy'],
      ask: 'small village',
    })
    expect(r).toMatchObject({
      kind: 'mix',
      title: 'Cozy Fantasy and Mystery',
      picks: { genres: ['Fantasy', 'Mystery'], moods: ['Cozy'], ask: 'small village' },
    })
    expect(r!.kind === 'mix' && r!.patterns).toEqual(expect.arrayContaining(['%mystery%', '%fantasy%']))
    expect(r!.sentence).toContain('small village')
    // The same picks in another order are the same list.
    expect(
      parseListRequest({ genres: ['Fantasy', 'Mystery'], moods: ['Cozy'], ask: 'Small  village' })!.key,
    ).toBe(r!.key)
  })
  it('caps picks at three of each', () => {
    const r = parseListRequest({ moods: ['Cozy', 'Dark', 'Funny', 'Hopeful'] })
    expect(r!.picks.moods).toHaveLength(3)
  })
  it('rejects unknown presets and empty asks', () => {
    expect(parseListRequest({ genre: 'Cookbooks' })).toBeNull()
    expect(parseListRequest({ ask: 'hi' })).toBeNull()
    expect(parseListRequest({})).toBeNull()
  })
})

describe('listScore', () => {
  it('weighs the request above taste and uses popularity only as a tie-breaker', () => {
    expect(listScore(0.9, 0.7, 0)).toBeGreaterThan(listScore(0.7, 0.9, 0))
    expect(listScore(0.8, 0.8, 10_000) - listScore(0.8, 0.8, 0)).toBeLessThan(0.05)
    expect(listScore(0.8, null, 0)).toBeCloseTo(0.8)
  })
})

describe('interleave', () => {
  it('places one extra after every third item and appends the rest', () => {
    expect(interleave<number | string>([1, 2, 3, 4, 5, 6], ['a', 'b', 'c'])).toEqual([
      1,
      2,
      3,
      'a',
      4,
      5,
      6,
      'b',
      'c',
    ])
    expect(interleave([], ['a'])).toEqual(['a'])
  })
})
