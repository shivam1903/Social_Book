import { describe, expect, it } from 'vitest'
import { isEditionLine, parseSeries, seriesKey } from '../../supabase/functions/_shared/series-name'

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
    ])
      expect(isEditionLine(n)).toBe(true)
  })
})
