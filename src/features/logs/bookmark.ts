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

/**
 * "About N days to finish at your pace": pages left divided by the pages you read on an average
 * reading day over the last 14 days, on this book when you've logged it on 2+ days, else across
 * all your books. Null when we can't tell (no page count, nothing left, too few logs).
 */
export function daysToFinish(opts: {
  bookId: string
  bookmark: number | null | undefined
  pageCount: number | null | undefined
  logs: { book_id: string; log_date: string; pages: number | null }[]
  /** YYYY-MM-DD, the reader's today. */
  today: string
  windowDays?: number
}): number | null {
  const { bookmark, pageCount } = opts
  if (!pageCount || pageCount <= 0) return null
  const left = pageCount - (bookmark ?? 0)
  if (left <= 0) return null
  const since = new Date(`${opts.today}T00:00:00Z`)
  since.setUTCDate(since.getUTCDate() - ((opts.windowDays ?? 14) - 1))
  const from = since.toISOString().slice(0, 10)
  const recent = opts.logs.filter((l) => (l.pages ?? 0) > 0 && l.log_date >= from && l.log_date <= opts.today)
  const pace = (rows: typeof recent) => {
    const days = new Map<string, number>()
    for (const l of rows) days.set(l.log_date, (days.get(l.log_date) ?? 0) + (l.pages ?? 0))
    if (days.size < 2) return null
    return [...days.values()].reduce((a, b) => a + b, 0) / days.size
  }
  const perDay = pace(recent.filter((l) => l.book_id === opts.bookId)) ?? pace(recent)
  if (!perDay || perDay <= 0) return null
  return Math.max(1, Math.ceil(left / perDay))
}
