import { Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { countByStatus, useSetShelf, useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import { StarRating } from '@/features/books/StarRating'
import { cn } from '@/lib/utils'
import type { ShelfStatus } from '@/types/app'

export function Shelves() {
  const [tab, setTab] = useState<ShelfStatus>('reading')
  const { data = [], isPending } = useShelf()
  const setShelf = useSetShelf()
  const counts = countByStatus(data)
  const items = data.filter((i) => i.status === tab)

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Shelves</h1>
        <Link to="/search" className="flex items-center gap-1 text-sm font-medium text-brand-600">
          <Search className="size-4" aria-hidden /> Add a book
        </Link>
      </div>
      <div role="tablist" className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm">
        {(['want', 'reading', 'read'] as ShelfStatus[]).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
            className={cn('rounded-full py-1.5', tab === s && 'bg-white font-semibold shadow-sm')}
          >
            {SHELF_LABELS[s]} <span className="text-stone-500">{counts[s]}</span>
          </button>
        ))}
      </div>
      {isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-stone-500">
          Nothing here yet.{' '}
          <Link to="/search" className="text-brand-600">
            Find a book
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((i) => (
            <li key={i.book_id} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm">
              <Link to={`/book/${i.book_id}`} className="shrink-0">
                <BookCover book={i.book} className="w-14" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={`/book/${i.book_id}`} className="line-clamp-2 font-medium">
                  {i.book.title}
                </Link>
                <p className="truncate text-sm text-stone-500">{i.book.authors.join(', ')}</p>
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
