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
  const [hero, ...rest] = data
  const want = (id: string) => setShelf.mutate({ bookId: id, status: 'want', source: 'series' })
  const addButton = (id: string, big?: boolean) =>
    onShelf.has(id) ? (
      <span className="flex items-center gap-1 text-sm font-semibold text-brand-600">
        <Check className="size-4" aria-hidden /> Added
      </span>
    ) : (
      <button
        type="button"
        onClick={() => want(id)}
        className={
          big
            ? 'flex items-center justify-center gap-1 self-start rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-on-primary'
            : 'flex items-center justify-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-sm font-semibold text-on-primary'
        }
      >
        <Plus className="size-4" aria-hidden /> Want to read
      </button>
    )
  return (
    <section aria-labelledby="next-in-series" className="flex flex-col gap-2">
      <h2 id="next-in-series" className="text-lg font-extrabold">
        {copy.hints.nextInSeries}
      </h2>
      <div className="flex flex-col gap-3" data-testid="next-in-series">
        <div className="flex gap-4 rounded-[var(--radius-card)] border border-brand-200 bg-surface p-4">
          <Link to={`/book/${hero.book.id}`} className="shrink-0 pt-1">
            <BookCover book={hero.book} className="w-24 shadow-lg" />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="inline-flex -rotate-2 self-start rounded-full bg-lime px-2.5 py-0.5 text-xs font-extrabold text-ink">
              #{positionText(hero.series_position)} in {hero.series_name}
            </span>
            <Link to={`/book/${hero.book.id}`} className="font-book text-xl leading-tight font-extrabold">
              {hero.book.title}
            </Link>
            <p className="text-sm text-stone-600">{copy.series.notDone(hero.after_title)}</p>
            {addButton(hero.book.id, true)}
          </div>
        </div>
        {rest.length > 0 && (
          <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
            {rest.map((n) => (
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
                {addButton(n.book.id)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
