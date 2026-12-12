/**
 * What saving "I read up to page N" will do, worked out in the browser for the hint under the
 * page field. The database does the real maths (log_reading); this mirrors it for the latest day.
 */
export type BookmarkPreview =
  | { kind: 'empty' }
  /** Moves the bookmark on: these are today's pages. */
  | { kind: 'forward'; pages: number; reachesEnd: boolean; pastEnd: boolean }
  /** Behind the bookmark: saving moves the bookmark back and logs no pages. */
  | { kind: 'behind'; bookmark: number }
  /** Same page as the bookmark: nothing new to log. */
  | { kind: 'same'; bookmark: number }

export function previewBookmark(opts: {
  /** The page the reader typed. */
  page: number | null
  /** user_books.current_page; null for a book never logged by page. */
  bookmark: number | null
  /** First log only: where they were before. */
  startPage?: number | null
  pageCount?: number | null
}): BookmarkPreview {
  const { page, pageCount } = opts
  if (page === null || !Number.isFinite(page) || page < 0) return { kind: 'empty' }
  const from = opts.bookmark ?? Math.max(0, opts.startPage ?? 0)
  if (opts.bookmark !== null && page < opts.bookmark) return { kind: 'behind', bookmark: opts.bookmark }
  if (page === from) return { kind: 'same', bookmark: from }
  if (page < from) return { kind: 'empty' } // first log, page before the start they gave
  const known = pageCount && pageCount > 0 ? pageCount : null
  return {
    kind: 'forward',
    pages: page - from,
    reachesEnd: known !== null && page >= known,
    pastEnd: known !== null && page > known,
  }
}

/** How far through the book the bookmark is, 0 to 100, or null when we don't know its length. */
export function bookmarkPercent(bookmark: number | null | undefined, pageCount: number | null | undefined) {
  if (bookmark == null || !pageCount || pageCount <= 0) return null
  return Math.max(0, Math.min(100, Math.round((bookmark / pageCount) * 100)))
}

/** The page count of your copy: your own edition's count when you set one, else the catalogue's. */
export function editionPages(
  entry:
    { page_count_override?: number | null; book?: { page_count: number | null } | null } | null | undefined,
): number | null {
  return entry?.page_count_override ?? entry?.book?.page_count ?? null
}
