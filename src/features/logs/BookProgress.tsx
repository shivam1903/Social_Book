import { bookmarkPercent } from './bookmark'

/** How far through a book you are: a bar and "Page 142 of 320, 44%", from the bookmark. */
export function BookProgress({
  bookmark,
  pageCount,
  className,
  label,
}: {
  bookmark: number | null | undefined
  pageCount: number | null | undefined
  className?: string
  /** Words before the page, e.g. "Bookmark left on" for a paused book. */
  label?: string
}) {
  if (bookmark == null || bookmark <= 0) return null
  const pct = bookmarkPercent(bookmark, pageCount)
  return (
    <div className={className} data-testid="book-progress">
      {pct !== null && (
        <span
          role="progressbar"
          aria-label="Read so far"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="block h-1.5 overflow-hidden rounded-full bg-stone-100"
        >
          <span className="block h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
        </span>
      )}
      <p className="mt-1 text-xs text-stone-600">
        {pct !== null ? (
          <>
            {label ? `${label} page` : 'Page'} {bookmark} of {pageCount},{' '}
            <span className="font-semibold text-stone-900">{pct}%</span>
          </>
        ) : (
          <>
            {label ?? 'Bookmark on'} page {bookmark}
          </>
        )}
      </p>
    </div>
  )
}
