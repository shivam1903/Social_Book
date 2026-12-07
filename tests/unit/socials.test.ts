import { describe, expect, it } from 'vitest'
import { NETWORKS, parseHandle } from '@/features/profile/socials'

const [x, insta, linkedin] = NETWORKS

describe('social handles', () => {
  it('takes usernames, @names and pasted profile links', () => {
    expect(parseHandle(x, '@book_worm')).toBe('book_worm')
    expect(parseHandle(x, 'https://twitter.com/book_worm?s=21')).toBe('book_worm')
    expect(parseHandle(x, 'x.com/book_worm')).toBe('book_worm')
    expect(parseHandle(insta, 'https://www.instagram.com/reads.daily/')).toBe('reads.daily')
    expect(parseHandle(linkedin, 'https://www.linkedin.com/in/jane-doe-123/')).toBe('jane-doe-123')
    expect(parseHandle(linkedin, 'jane-doe')).toBe('jane-doe')
  })
  it('is empty for blank input and null for invalid input or the wrong site', () => {
    expect(parseHandle(x, '  ')).toBe('')
    expect(parseHandle(x, 'has space')).toBeNull()
    expect(parseHandle(x, 'https://instagram.com/someone')).toBeNull()
    expect(parseHandle(x, 'waytoolongusername123')).toBeNull()
  })
})
