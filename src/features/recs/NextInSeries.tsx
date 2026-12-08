import { Check, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useSetShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { positionText, useNextInSeries } from '@/features/books/series'
import { copy } from '@/copy'

/** The next book in each series you've been reading, at the top of Picks. */
export function NextInSeries({ onShelf }: { onShelf: Set<string> }) {
  const { data = [] } = useNextInSeries()
  const setShelf = useSetShelf()
  if (!data.length) return null
  return (
    <section aria-labelledby="next-in-series" className="flex flex-col gap-2">
      <h2 id="next-in-series" className="font-extrabold">
        {copy.hints.nextInSeries}
      </h2>
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1" data-testid="next-in-series">
        {data.map((n) => (
          <li
            key={n.book.id}
            className="flex w-40 shrink-0 flex-col gap-1.5 rounded-2xl border border-stone-200 bg-surface p-2.5"
          >
            <Link to={`/book/${n.book.id}`} className="flex gap-2">
              <BookCover book={n.book} className="w-12 shrink-0" />
              <span className="min-w-0">
                <span className="font-book line-clamp-2 text-sm font-semibold leading-tight">
                  {n.book.title}
                </span>
                <span className="mt-0.5 block text-xs text-stone-500">
                  #{positionText(n.series_position)} in {n.series_name}
                </span>
              </span>
            </Link>
            <p className="line-clamp-1 text-xs text-stone-500">After {n.after_title}</p>
            {onShelf.has(n.book.id) ? (
              <span className="flex items-center gap-1 text-sm font-medium text-brand-600">
                <Check className="size-4" aria-hidden /> Added
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShelf.mutate({ bookId: n.book.id, status: 'want', source: 'series' })}
                className="flex items-center justify-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-sm font-medium text-on-primary"
              >
                <Plus className="size-4" aria-hidden /> Want to read
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
