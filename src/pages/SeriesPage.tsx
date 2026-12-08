import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { positionText, useSeriesDetail } from '@/features/books/series'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import { cn } from '@/lib/utils'

/** A series in reading order, with where you are in it. */
export function SeriesPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data = [], isPending } = useSeriesDetail(id)
  const { data: shelf = [] } = useShelf()
  const status = new Map(shelf.map((s) => [s.book_id, s.status]))
  const name = data[0]?.series_name
  const read = data.filter((e) => status.get(e.book.id) === 'read').length

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="-ml-2 rounded-full p-2 hover:bg-stone-100"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <h1 className="truncate text-xl font-bold">{name ?? 'Series'}</h1>
      </div>
      {isPending ? (
        <p className="text-stone-500">Lining up the volumes…</p>
      ) : !data.length ? (
        <p className="text-stone-500">The volumes of this saga are still hiding from our catalogue.</p>
      ) : (
        <>
          <p className="-mt-2 text-sm text-stone-600">
            {data.length} {data.length === 1 ? 'book' : 'books'}
            {read > 0 && ` · you’ve read ${read}`}
          </p>
          <ol className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
            {data.map((e, i) => {
              const s = status.get(e.book.id)
              return (
                <li key={`${e.book.id}-${i}`} data-testid="series-book">
                  <Link to={`/book/${e.book.id}`} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="font-book w-8 shrink-0 text-center text-2xl font-semibold text-stone-400">
                      {positionText(e.book_position) ?? '·'}
                    </span>
                    <BookCover book={e.book} className="w-11 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="font-book line-clamp-2 font-semibold leading-snug">
                        {e.book.title}
                      </span>
                      <span className="block text-xs text-stone-500">
                        {[e.position_label, e.book.first_published].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {s && (
                      <span
                        className={cn(
                          'flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                          s === 'read' ? 'bg-brand-600 text-on-primary' : 'bg-brand-50 text-brand-800',
                        )}
                      >
                        {s === 'read' && <Check className="size-3" aria-hidden />}
                        {SHELF_LABELS[s]}
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}
