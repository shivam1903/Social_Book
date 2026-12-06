import { describe, expect, it } from 'vitest'
import { dedupeBooks, dedupeKey, isJunk } from '../../supabase/functions/_shared/dedupe.ts'

describe('dedupeKey', () => {
  it('ignores subtitles, leading articles, punctuation and first names', () => {
    expect(dedupeKey('The Hobbit', ['J.R.R. Tolkien'])).toBe('hobbit|tolkien')
    expect(dedupeKey('Hobbit, or, There and Back Again', ['J. R. R. Tolkien'])).not.toBe('hobbit|tolkien')
    expect(dedupeKey('Sapiens: A Brief History of Humankind', ['Yuval Noah Harari'])).toBe('sapiens|harari')
    expect(dedupeKey('Pride and Prejudice (Penguin Classics)', ['Jane Austen'])).toBe(
      dedupeKey('Pride and Prejudice', ['JANE AUSTEN']),
    )
  })
  it('keeps books by different authors apart', () => {
    expect(dedupeKey('The Hobbit', ['Charles Dixon'])).not.toBe(dedupeKey('The Hobbit', ['J.R.R. Tolkien']))
  })
})

describe('isJunk', () => {
  it('flags omnibus, adaptation, summary and authorless records', () => {
    expect(isJunk('Novels (Emma / Persuasion)', ['Jane Austen'])).toBe(true)
    expect(isJunk('Romeo and Juliet (adaptation)', ['William Shakespeare'])).toBe(true)
    expect(isJunk('Harry Potter (series) 1-7', ['J. K. Rowling'])).toBe(true)
    expect(isJunk('Summary of Sapiens', ['BookNation'])).toBe(true)
    expect(isJunk('Sapiens', ['Book Summary'])).toBe(true)
    expect(isJunk('The Hobbit', [])).toBe(true)
  })
  it('leaves ordinary books alone', () => {
    expect(isJunk('The Hobbit', ['J.R.R. Tolkien'])).toBe(false)
    expect(isJunk('Books of Blood', ['Clive Barker'])).toBe(false)
    expect(isJunk('A Summary of the Universe', ['Someone'])).toBe(false)
  })
})

describe('dedupeBooks', () => {
  it('keeps the first record of each book and drops junk', () => {
    const books = [
      { title: 'Pride and Prejudice', authors: ['Jane Austen'], id: 1 },
      { title: 'Pride and Prejudice', authors: ['Jane Austen'], id: 2 },
      { title: 'Pride and Prejudice [adaptation]', authors: ['Fern Siegel'], id: 3 },
      { title: 'Pride and Prejudice and Zombies', authors: ['Seth Grahame-Smith'], id: 4 },
    ]
    expect(dedupeBooks(books).map((b) => b.id)).toEqual([1, 4])
  })
})

describe('dedupeKey author roles', () => {
  it('ignores a bracketed role after the name', () => {
    expect(dedupeKey('The Alchemist', ['Paulo Coelho (Author)'])).toBe(
      dedupeKey('The Alchemist', ['Paulo Coelho']),
    )
  })
})
