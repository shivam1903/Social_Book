import { describe, expect, it } from 'vitest'
import { bookmarkPercent, previewBookmark } from '@/features/logs/bookmark'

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
