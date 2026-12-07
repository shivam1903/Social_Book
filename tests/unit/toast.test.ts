import { describe, expect, it } from 'vitest'
import { friendlyError } from '@/lib/toast'

describe('friendlyError', () => {
  it('reads the message of plain error objects instead of showing [object Object]', () => {
    expect(friendlyError({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(
      'That took too long. Please try again.',
    )
    expect(friendlyError({ message: 'not allowed' })).toBe('not allowed')
    expect(friendlyError({ code: 'x' })).toBe('Something went wrong.')
    expect(friendlyError(new Error('boom'))).toBe('boom')
  })
})
