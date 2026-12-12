import { describe, expect, it } from 'vitest'
import { bookmarkPercent, daysToFinish, previewBookmark } from '@/features/logs/bookmark'

describe('previewBookmark', () => {
  it('counts pages from the bookmark', () => {
    expect(previewBookmark({ page: 142, bookmark: 120, pageCount: 300 })).toEqual({
      kind: 'forward',
      pages: 22,
      reachesEnd: false,
      pastEnd: false,
    })
  })

  it('first log counts from the start page, or from page 0', () => {
    expect(previewBookmark({ page: 40, bookmark: null, startPage: 10 })).toMatchObject({ pages: 30 })
    expect(previewBookmark({ page: 40, bookmark: null })).toMatchObject({ pages: 40 })
  })

  it('a page behind the bookmark is a correction, never negative pages', () => {
    expect(previewBookmark({ page: 50, bookmark: 120 })).toEqual({ kind: 'behind', bookmark: 120 })
  })

  it('the same page logs nothing new', () => {
    expect(previewBookmark({ page: 120, bookmark: 120 })).toEqual({ kind: 'same', bookmark: 120 })
  })

  it('spots the last page and pages past it', () => {
    expect(previewBookmark({ page: 300, bookmark: 280, pageCount: 300 })).toMatchObject({
      reachesEnd: true,
      pastEnd: false,
    })
    expect(previewBookmark({ page: 320, bookmark: 280, pageCount: 300 })).toMatchObject({
      reachesEnd: true,
      pastEnd: true,
    })
    expect(previewBookmark({ page: 320, bookmark: 280, pageCount: null })).toMatchObject({
      reachesEnd: false,
    })
  })

  it('nothing typed shows nothing', () => {
    expect(previewBookmark({ page: null, bookmark: 10 })).toEqual({ kind: 'empty' })
  })
})

describe('bookmarkPercent', () => {
  it('caps at 100 and needs a page count', () => {
    expect(bookmarkPercent(150, 300)).toBe(50)
    expect(bookmarkPercent(320, 300)).toBe(100)
    expect(bookmarkPercent(150, null)).toBeNull()
    expect(bookmarkPercent(null, 300)).toBeNull()
  })
})

describe('daysToFinish', () => {
  const today = '2026-12-12'
  const log = (book_id: string, log_date: string, pages: number | null) => ({ book_id, log_date, pages })
  it('uses your pace on this book', () => {
    const logs = [log('a', '2026-12-10', 20), log('a', '2026-12-11', 30), log('b', '2026-12-11', 100)]
    // 25 pages a reading day, 100 left.
    expect(daysToFinish({ bookId: 'a', bookmark: 200, pageCount: 300, logs, today })).toBe(4)
  })
  it('adds up two sittings on one day', () => {
    const logs = [log('a', '2026-12-11', 10), log('a', '2026-12-11', 10), log('a', '2026-12-12', 20)]
    expect(daysToFinish({ bookId: 'a', bookmark: 0, pageCount: 100, logs, today })).toBe(5)
  })
  it('falls back to your overall pace with too few logs of this book', () => {
    const logs = [log('a', '2026-12-12', 5), log('b', '2026-12-10', 40), log('b', '2026-12-11', 40)]
    // Overall: (40 + 40 + 5) pages over 3 reading days, about 28 a day.
    expect(daysToFinish({ bookId: 'a', bookmark: 0, pageCount: 85, logs, today })).toBe(3)
  })
  it('ignores logs older than two weeks and minutes-only logs', () => {
    const logs = [log('a', '2026-11-01', 50), log('a', '2026-11-02', 50), log('a', '2026-12-11', null)]
    expect(daysToFinish({ bookId: 'a', bookmark: 0, pageCount: 100, logs, today })).toBeNull()
  })
  it('is null without a page count or when done', () => {
    const logs = [log('a', '2026-12-10', 20), log('a', '2026-12-11', 30)]
    expect(daysToFinish({ bookId: 'a', bookmark: 10, pageCount: null, logs, today })).toBeNull()
    expect(daysToFinish({ bookId: 'a', bookmark: 300, pageCount: 300, logs, today })).toBeNull()
  })
})
