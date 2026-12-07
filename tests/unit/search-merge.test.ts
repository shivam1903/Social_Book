import { describe, expect, it } from 'vitest'
import { mergeResults, titleOnlyKey } from '@/features/books/api'
import type { Book } from '@/types/app'

const book = (id: string, title: string, author: string, popularity: number): Book => ({
  id,
  ol_work_key: `/works/${id}`,
  title,
  authors: [author],
  description: null,
  subjects: [],
  cover_url: null,
  page_count: null,
  first_published: null,
  isbn13: null,
  popularity,
})

describe('mergeResults', () => {
  it('shows each book once and hides far less-read records with the same title', () => {
    const local = [
      book('1', 'The Hobbit', 'J.R.R. Tolkien', 9000),
      book('2', 'The Hobbit', 'Charles Dixon', 40),
    ]
    const remote = [
      book('1', 'The Hobbit', 'J.R.R. Tolkien', 9000),
      book('3', 'The Hobbit: An Unexpected Journey', 'Brian Sibley', 30),
      book('4', 'The History of the Hobbit', 'John D. Rateliff', 25),
    ]
    expect(mergeResults(local, remote).map((b) => b.id)).toEqual(['1', '4'])
  })
  it('keeps same-title books that are both widely read', () => {
    const r = mergeResults([book('a', 'Atonement', 'Ian McEwan', 3000), book('b', 'Atonement', 'Other', 400)])
    expect(r).toHaveLength(2)
  })
})

describe('titleOnlyKey', () => {
  it('drops subtitles and leading articles', () => {
    expect(titleOnlyKey('The Hobbit: or There and Back Again')).toBe('hobbit')
    expect(titleOnlyKey('Sapiens (Illustrated)')).toBe('sapiens')
  })
  it("puts the named author's other books after the best title matches, without repeats", () => {
    const top = book('k', 'Kane & Abel', 'Jeffrey Archer', 400)
    const more = [top, book('n', 'Next in Line', 'Jeffrey Archer', 10)]
    expect(mergeResults([top], [], more).map((b) => b.id)).toEqual(['k', 'n'])
  })
})
