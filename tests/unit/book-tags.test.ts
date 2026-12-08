import { describe, expect, it } from 'vitest'
import { normaliseTag } from '@/features/books/BookTags'

describe('normaliseTag', () => {
  it('drops the hash, squeezes spaces and lower-cases', () => {
    expect(normaliseTag('  #Found   Family ')).toBe('found family')
  })
  it('caps the length at 30', () => {
    expect(normaliseTag('x'.repeat(40))).toHaveLength(30)
  })
})
