import { describe, expect, it } from 'vitest'
import { copy, lines, vary } from '@/copy'

describe('rotating copy', () => {
  it('keeps the same line while the page stays the same', () => {
    window.history.pushState({}, '', '/one')
    const first = copy.empty.feed
    for (let i = 0; i < 10; i++) expect(copy.empty.feed).toBe(first)
    expect(lines.empty.feed).toContain(first)
  })

  it('picks a different line when you come back to a page', () => {
    window.history.pushState({ key: 'v1' }, '', '/a')
    const before = vary('test.spot', ['x', 'y', 'z'])
    expect(vary('test.spot', ['x', 'y', 'z'])).toBe(before)
    window.history.pushState({ key: 'v2' }, '', '/b')
    window.history.pushState({ key: 'v3' }, '', '/a')
    expect(vary('test.spot', ['x', 'y', 'z'])).not.toBe(before)
  })

  it('every variant is non-empty and short', () => {
    for (const group of Object.values(lines))
      for (const options of Object.values(group))
        for (const line of options) {
          expect(line.trim()).not.toBe('')
          expect(line.split(/\s+/).length).toBeLessThanOrEqual(18)
        }
  })
})
