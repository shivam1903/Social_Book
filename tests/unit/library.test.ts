import { describe, expect, it } from 'vitest'
import { countLibrary, exportDate, parseCsv, parseLibrary, shelfStatus } from '@/features/imports/library'

const GOODREADS = [
  'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies',
  '2767052,"The Hunger Games (The Hunger Games, #1)",Suzanne Collins,"Collins, Suzanne",,"=""0439023483""","=""9780439023481""",5,4.33,Scholastic,Hardcover,374,2008,2008,2021/03/14,2020/12/01,,,read,"Loved it.<br/><br/>Tense, ""fast"" &amp; sharp",,,1,0',
  '1,Dune,Frank Herbert,"Herbert, Frank",,"=""""","=""""",0,4.2,Ace,Paperback,600,1990,1965,,2024/01/05,to-read,to-read (#1),to-read,,,,0,0',
  '2,Ulysses,James Joyce,"Joyce, James",,,,0,3.7,,,,,,,2023/02/02,abandoned,,abandoned,,,,0,0',
].join('\r\n')

const STORYGRAPH = [
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?',
  'Piranesi,Susanna Clarke,,9781635575996,hardcover,read,2023/01/01,2023/02/10,2023/02/01-2023/02/10,1,,,,,,,,4.25,,,,,No',
  '"Project Hail Mary","Andy Weir, Ray Porter",,9780593135204,audio,paused,2024/03/03,,,0,,,,,,,,,,,,,No',
  'Normal People,Sally Rooney,,,,did-not-finish,2022/05/05,,,0,,,,,,,,,,,,,No',
].join('\n')

describe('library import', () => {
  it('parses quoted CSV with commas, quotes and line breaks', () => {
    expect(parseCsv('a,"b, c","d ""e""\nf"\r\n1,2,3\n')).toEqual([
      ['a', 'b, c', 'd "e"\nf'],
      ['1', '2', '3'],
    ])
  })
  it('reads a Goodreads export', () => {
    const { source, rows } = parseLibrary(GOODREADS)
    expect(source).toBe('goodreads')
    expect(rows[0]).toEqual({
      title: 'The Hunger Games (The Hunger Games, #1)',
      author: 'Suzanne Collins',
      isbn13: '9780439023481',
      status: 'read',
      rating: 5,
      readOn: '2021-03-14',
      addedOn: '2020-12-01',
      review: 'Loved it.\n\nTense, "fast" & sharp',
    })
    expect(rows[1]).toMatchObject({ status: 'want', rating: null, isbn13: null, readOn: null })
    expect(rows[2].status).toBe('dnf')
  })
  it('reads a StoryGraph export', () => {
    const { source, rows } = parseLibrary(STORYGRAPH)
    expect(source).toBe('storygraph')
    expect(rows[0]).toMatchObject({
      author: 'Susanna Clarke',
      // StoryGraph's quarter stars round to our half stars.
      rating: 4.5,
      readOn: '2023-02-10',
      status: 'read',
    })
    expect(rows[1]).toMatchObject({ author: 'Andy Weir', status: 'paused' })
    expect(countLibrary(rows)).toEqual({ want: 0, reading: 0, read: 1, paused: 1, dnf: 1 })
  })
  it('rejects other files', () => {
    expect(() => parseLibrary('name,email\na,b')).toThrow(/Goodreads or StoryGraph/)
  })
  it('maps shelves and dates', () => {
    expect(shelfStatus('currently-reading')).toBe('reading')
    expect(shelfStatus('on-hold')).toBe('paused')
    expect(shelfStatus('favourites')).toBe('want')
    expect(exportDate('2023/5/4')).toBe('2023-05-04')
    expect(exportDate('')).toBeNull()
  })
})
