import { describe, expect, it } from 'vitest'
import { normaliseUsername, toggle, validateTaste } from '@/features/profile/taste'

describe('taste helpers', () => {
  it('needs at least 3 genres', () => {
    expect(validateTaste(['Fantasy', 'Horror'])).toMatch(/at least 3/)
    expect(validateTaste(['Fantasy', 'Horror', 'Poetry'])).toBeNull()
  })
  it('toggles values', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggle(['a', 'b'], 'a')).toEqual(['b'])
  })
  it('normalises usernames', () => {
    expect(normaliseUsername('  Priya_Reads ')).toEqual({ value: 'priya_reads', error: null })
    expect(normaliseUsername('ab').error).not.toBeNull()
    expect(normaliseUsername('no spaces').error).not.toBeNull()
  })
})
