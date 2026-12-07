import { describe, expect, it } from 'vitest'
import { parseSeries, seriesKey } from '../../supabase/functions/_shared/series-name'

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
