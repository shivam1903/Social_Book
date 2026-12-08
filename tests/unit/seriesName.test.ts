import { describe, expect, it } from 'vitest'
import { isEditionLine, parseSeries, seriesKey } from '../../supabase/functions/_shared/series-name'
import { cleanTitle, pickVolumes } from '../../supabase/functions/_shared/hardcover-volumes'

describe('parseSeries', () => {
  it.each([
    ['William Warwick novel ; 3', 'William Warwick', 3],
    ['Robert Langdon ; 5', 'Robert Langdon', 5],
    ['The Clifton chronicles ; v. 2', 'Clifton chronicles', 2],
    ['Jack Reacher, #12', 'Jack Reacher', 12],
    ['Expanse ; bk. 4', 'Expanse', 4],
    ['Discworld series -- 7', 'Discworld', 7],
    ['Harry Potter (2)', 'Harry Potter', 2],
    ['Book 2 of the Shiva Trilogy', 'Shiva Trilogy', 2],
    ['Ram Chandra series ; 1', 'Ram Chandra', 1],
  ])('%s', (raw, name, n) => {
    expect(parseSeries(raw)).toEqual({ name, n })
  })

  it('needs a number', () => {
    expect(parseSeries('Penguin classics')).toBeNull()
    expect(parseSeries('Clifton chronicles')).toBeNull()
  })
})

describe('seriesKey', () => {
  it('matches spellings of one series', () => {
    expect(seriesKey('The Clifton Chronicles')).toBe(seriesKey('Clifton chronicles'))
    expect(seriesKey('Ram Chandra Series')).toBe(seriesKey('Ram Chandra'))
  })
})

describe('isEditionLine', () => {
  it('keeps story series', () => {
    for (const n of [
      'Robert Langdon',
      'William Warwick',
      'Clifton chronicles',
      'Jack Reacher',
      'Expanse',
      'Harry Potter',
      'Alex Rider',
      'Thursday Murder Club',
      'Anita Blake, Vampire Hunter',
      'Tales of the Otori',
      "Hitchhiker's Guide to the Galaxy",
      'Memory, sorrow and thorn',
      'His Dark Materials',
      'Irish Country',
      'The Greek Gods',
      'H.I.V.E.  Higher Institute of Villainous Education',
    ])
      expect(isEditionLine(n)).toBe(false)
  })
  it('drops publisher lines, collected works and translations', () => {
    for (const n of [
      'Penguin classics',
      'novels of Jane Austen',
      'Obras de Jeffrey Archer',
      'Kelisidi tan an',
      "Fu'ermosi tan an",
      'Percy Jackson e Os Olimpianos',
      'Booth, Edwin  The prompt-',
      'Harry Potter  Français',
      'Sheikusupia zenshū',
      'Roberts, Nora. Inn BoonsBoro trilogy',
      'Otherland, Bd',
      'Harry Potter Deutsch',
      'Harry Potter English',
      'Harry Potter Traditional Chinese',
    ])
      expect(isEditionLine(n)).toBe(true)
  })
})

describe('Hardcover volumes', () => {
  const entry = (position: number | null, title: string, o: Record<string, unknown> = {}) => ({
    position,
    featured: (o.featured as boolean) ?? true,
    book: {
      id: Math.floor(Math.random() * 1e6),
      title,
      canonical_id: (o.canonical as number | null) ?? null,
      compilation: (o.compilation as boolean) ?? false,
      book_category_id: (o.category as number) ?? 1,
      release_year: (o.year as number) ?? 2000,
      default_physical_edition: { isbn_13: null, language: { code3: (o.lang as string) ?? 'eng' } },
      contributions: [{ author: { name: 'Lee Child' } }],
    },
  })
  it('cleans series suffixes from titles', () => {
    expect(cleanTitle('The Enemy: A Jack Reacher Novel')).toBe('The Enemy')
    expect(cleanTitle('Die Trying: Jack Reacher, Book 2')).toBe('Die Trying')
    expect(cleanTitle('Dune (Dune #1)')).toBe('Dune')
    expect(cleanTitle('Mistborn: The Final Empire')).toBe('Mistborn: The Final Empire')
    expect(cleanTitle('Harry Potter and the Cursed Child - Parts One & Two by J.K. Rowling')).toBe(
      'Harry Potter and the Cursed Child',
    )
    expect(cleanTitle('8. Harry Potter and the Cursed Child')).toBe('Harry Potter and the Cursed Child')
    expect(cleanTitle('Stand by Me')).toBe('Stand by Me')
  })
  it('picks one English record per place and skips sets, translations and unnumbered entries', () => {
    const picked = pickVolumes([
      entry(1, 'Killing Floor', { compilation: true }),
      entry(1, 'Lee Child Collection: Killing Floor, Die Trying, Tripwire', { compilation: true, lang: '' }),
      entry(1, 'Poziom śmierci', { canonical: 5, featured: false }),
      entry(2, 'Die Trying: Jack Reacher, Book 2', { lang: 'fre' }),
      entry(2, 'Die Trying'),
      entry(3, 'Ausgeliefert', { lang: 'ger', featured: false }),
      entry(null, "Jack Reacher's Rules"),
      entry(16.5, 'Deep Down'),
      entry(17, 'Jack Reacher: The Graphic Novel', { category: 4 }),
      entry(18, 'Second Son', { category: 3 }),
    ])
    expect(picked.map((v) => [v.position, v.title])).toEqual([
      [1, 'Killing Floor'],
      [2, 'Die Trying'],
      [16.5, 'Deep Down'],
      [18, 'Second Son'],
    ])
    expect(picked.map((v) => v.main)).toEqual([true, true, false, false])
  })
})
