import { describe, expect, it } from 'vitest'
import { PULL_THRESHOLD, dampPull } from '@/components/PullToRefresh'

describe('pull to refresh', () => {
  it('damps the pull and caps it', () => {
    expect(dampPull(-10)).toBe(0)
    expect(dampPull(40)).toBe(20)
    expect(dampPull(PULL_THRESHOLD * 2)).toBe(PULL_THRESHOLD)
    expect(dampPull(1000)).toBe(96)
  })
})
