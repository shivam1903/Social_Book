import { describe, expect, it } from 'vitest'
import { topAuthors } from '@/features/books/yourAuthors'

const item = (author: string, status: 'read' | 'reading' | 'want', updated_at: string) => ({
  status,
  updated_at,
  book: { authors: [author] } as never,
})

describe('topAuthors', () => {
  it('ranks by books read or reading, then most recent; skips Want to read and roles', () => {
    expect(
      topAuthors([
        item('Jeffrey Archer', 'read', '2026-01-01'),
        item('Jeffrey Archer', 'read', '2026-01-02'),
        item('Paulo Coelho (Author)', 'reading', '2026-03-01'),
        item('Dan Brown', 'read', '2026-02-01'),
        item('Sally Rooney', 'want', '2026-04-01'),
      ]),
    ).toEqual(['Jeffrey Archer', 'Paulo Coelho', 'Dan Brown'])
  })
})
