import { BookPlus, ListOrdered, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { countByStatus, useSetShelf, useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import { readWhenLabel } from '@/features/books/readWhen'
import { StarRating } from '@/features/books/StarRating'
import { useReceivedRecs } from '@/features/friends/recs'
import { BookProgress } from '@/features/logs/BookProgress'
import { editionPages } from '@/features/logs/bookmark'
import { cn } from '@/lib/utils'
import type { ShelfItem, ShelfStatus } from '@/types/app'
import { copy } from '@/copy'
import { EmptyState } from '@/components/EmptyState'

export function Shelves() {
  const [params] = useSearchParams()
  const initial = params.get('tab')
  const [tab, setTab] = useState<ShelfStatus>(
    initial && initial in SHELF_LABELS ? (initial as ShelfStatus) : 'reading',
  )
  const { data = [], isPending } = useShelf()
  const setShelf = useSetShelf()
  const { data: recs = [] } = useReceivedRecs()
  const recByBook = new Map(recs.map((r) => [r.book_id, r]))
  const counts = countByStatus(data)
  const items = data.filter((i) => i.status === tab)
  // Read shelf is your reading history: most recently finished first, undated ones last.
  if (tab === 'read') items.sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''))

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[1.9rem] leading-tight font-extrabold">Shelves</h1>
        <div className="flex items-center gap-3">
          <Link to="/lists" className="flex items-center gap-1 text-sm font-medium text-brand-600">
            <ListOrdered className="size-4" aria-hidden /> Lists
          </Link>
          <Link to="/add-past" className="flex items-center gap-1 text-sm font-medium text-brand-600">
            <BookPlus className="size-4" aria-hidden /> Add past reads
          </Link>
          <Link to="/search" aria-label="Add a book" className="text-brand-600">
            <Search className="size-5" aria-hidden />
          </Link>
        </div>
      </div>
      <div role="tablist" className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm">
        {(['want', 'reading', 'read'] as ShelfStatus[]).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
            className={cn('rounded-full py-1.5', tab === s && 'bg-surface font-semibold shadow-sm')}
          >
            {SHELF_LABELS[s]} <span className="text-stone-500">{counts[s]}</span>
          </button>
        ))}
      </div>
      {/* Paused and Did not finish: smaller, and only once something is on them. */}
      {(counts.paused > 0 || counts.dnf > 0 || tab === 'paused' || tab === 'dnf') && (
        <div role="tablist" aria-label="More shelves" className="-mt-2 flex gap-2 text-sm">
          {(['paused', 'dnf'] as ShelfStatus[]).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={tab === s}
              onClick={() => setTab(s)}
              className={cn(
                'rounded-full border px-3 py-1',
                tab === s
                  ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800'
                  : 'border-stone-200 text-stone-600',
              )}
            >
              {SHELF_LABELS[s]} <span className="text-stone-500">{counts[s]}</span>
            </button>
          ))}
        </div>
      )}
      {isPending ? (
        <p className="text-stone-500">{copy.loading.shelves}</p>
      ) : items.length === 0 ? (
        <EmptyState
          title={tab === 'want' ? copy.empty.tbrTitle : copy.empty.shelfTitle}
          actions={
            <>
              <Link
                to={tab === 'read' ? '/add-past' : '/for-you'}
                className="rounded-full bg-brand-600 py-3 text-center font-bold text-on-primary"
              >
                {tab === 'read' ? 'Add books you’ve read' : copy.empty.showMyType}
              </Link>
              <Link
                to="/import"
                className="rounded-full border border-stone-300 py-3 text-center font-semibold"
              >
                {copy.empty.pasteReel}
              </Link>
            </>
          }
        >
          {copy.empty.shelf}
        </EmptyState>
      ) : tab === 'read' ? (
        <ReadHistory items={items} />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((i) => (
            <li key={i.book_id} className="flex gap-3 rounded-2xl border border-stone-200 bg-surface p-3">
              <div className="flex shrink-0 flex-col items-center gap-2">
                <Link to={`/book/${i.book_id}`}>
                  <BookCover book={i.book} className="w-14" />
                </Link>
                {i.status === 'reading' && (
                  <Link
                    to={`/log?book=${i.book_id}`}
                    aria-label={`Log ${i.book.title}`}
                    className="rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-on-primary"
                  >
                    {copy.bookmark.log}
                  </Link>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <Link to={`/book/${i.book_id}`} className="font-book line-clamp-2 font-semibold leading-snug">
                  {i.book.title}
                </Link>
                <p className="truncate text-sm text-stone-500">{i.book.authors.join(', ')}</p>
                {i.status !== 'want' && (
                  <BookProgress
                    bookmark={i.current_page}
                    pageCount={editionPages(i)}
                    label={i.status === 'reading' ? undefined : copy.bookmark.stoppedAt}
                    className="mt-1.5"
                  />
                )}
                {recByBook.get(i.book_id) && (
                  <p className="mt-1 text-xs">
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
                      from{' '}
                      {recByBook.get(i.book_id)!.from?.display_name ??
                        recByBook.get(i.book_id)!.from?.username}
                    </span>
                    {recByBook.get(i.book_id)!.note && (
                      <span className="ml-1 italic text-stone-600">“{recByBook.get(i.book_id)!.note}”</span>
                    )}
                  </p>
                )}
                <div className="mt-1">
                  <StarRating
                    size="sm"
                    value={i.rating}
                    onChange={(rating) => setShelf.mutate({ bookId: i.book_id, rating })}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The Read shelf as a reading history: covers grouped by the year you finished them. */
function ReadHistory({ items }: { items: ShelfItem[] }) {
  const groups = new Map<string, ShelfItem[]>()
  for (const i of items) {
    const year = i.finished_at ? i.finished_at.slice(0, 4) : 'Some time ago'
    groups.set(year, [...(groups.get(year) ?? []), i])
  }
  return (
    <div className="flex flex-col gap-6">
      {[...groups].map(([year, list]) => (
        <section key={year} aria-label={year} className="flex flex-col gap-3">
          <h2 className="flex items-baseline justify-between text-lg font-extrabold">
            {year}
            <span className="font-sans text-sm font-normal text-stone-500">
              {list.length} {list.length === 1 ? 'book' : 'books'}
            </span>
          </h2>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-5">
            {list.map((i) => (
              <li key={i.book_id}>
                <Link to={`/book/${i.book_id}`} className="flex flex-col gap-1">
                  <BookCover book={i.book} className="w-full" />
                  <span className="font-book mt-1 line-clamp-2 text-sm font-semibold leading-tight">
                    {i.book.title}
                  </span>
                  {i.rating ? <StarRating size="sm" value={i.rating} /> : null}
                  {readWhenLabel(i) && <span className="text-xs text-stone-500">{readWhenLabel(i)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
