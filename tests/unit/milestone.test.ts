import { describe, expect, it } from 'vitest'
import { parseMilestone } from '@/features/feed/PostCard'

describe('parseMilestone', () => {
  it('reads streak and books captions', () => {
    expect(parseMilestone('streak:30')).toEqual({ kind: 'streak', value: 30 })
    expect(parseMilestone('books:100')).toEqual({ kind: 'books', value: 100 })
  })
  it('ignores anything else', () => {
    expect(parseMilestone(null)).toBeNull()
    expect(parseMilestone('24')).toBeNull()
    expect(parseMilestone('streak:')).toBeNull()
  })
})
