import { useState } from 'react'
import { bookmarkPercent } from '@/features/logs/bookmark'
import { StarRating } from '@/features/books/StarRating'
import { Link } from 'react-router'
import { BookCover } from '@/features/books/BookCover'
import { cn } from '@/lib/utils'
import { useFriendShelf, type FriendShelfItem } from './api'
import { copy } from '@/copy'

const TABS = [
  { status: 'read', label: 'Read' },
  { status: 'want', label: 'Want to read' },
] as const

/** What a friend is reading now, and their Read and Want to read shelves. */
export function FriendShelves({ userId, name }: { userId: string; name: string }) {
  const { data = [], isPending } = useFriendShelf(userId)
  const [tab, setTab] = useState<'read' | 'want'>('read')
  if (isPending) return <p className="text-sm text-stone-500">{copy.loading.friendShelves}</p>
  const reading = data.filter((b) => b.status === 'reading')
  const shelf = data.filter((b) => b.status === tab)
  const count = (s: string) => data.filter((b) => b.status === s).length

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="friend-reading" className="flex flex-col gap-2">
        <h2 id="friend-reading" className="font-extrabold">
          Reading now
        </h2>
        {reading.length ? (
          <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1" data-testid="friend-reading">
            {reading.map((b) => (
              <li key={b.book_id} className="w-24 shrink-0">
                <Link to={`/book/${b.book_id}`} className="flex flex-col gap-1">
                  <BookCover book={b.book} className="w-24" />
                  <span className="font-book line-clamp-2 text-sm font-semibold leading-tight">
                    {b.book.title}
                  </span>
                  <span className="truncate text-xs text-stone-500">{b.book.authors[0]}</span>
                  {bookmarkPercent(b.current_page, b.book.page_count) !== null && (
                    <span className="text-xs font-semibold text-brand-700" data-testid="friend-progress">
                      {bookmarkPercent(b.current_page, b.book.page_count)}% in
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">{name} isn’t reading anything right now.</p>
        )}
      </section>

      <section aria-label={`${name}'s shelves`} className="flex flex-col gap-3">
        <div role="tablist" className="grid grid-cols-2 rounded-full bg-stone-100 p-1 text-sm">
          {TABS.map((t) => (
            <button
              key={t.status}
              type="button"
              role="tab"
              aria-selected={tab === t.status}
              onClick={() => setTab(t.status)}
              className={cn(
                'rounded-full py-1.5 font-medium',
                tab === t.status ? 'bg-surface text-stone-900 shadow-sm' : 'text-stone-500',
              )}
            >
              {t.label} <span className="tabular-nums text-stone-400">{count(t.status)}</span>
            </button>
          ))}
        </div>
        {shelf.length ? (
          <ShelfGrid items={shelf} showRating={tab === 'read'} />
        ) : (
          <p className="text-center text-sm text-stone-500">
            {tab === 'read' ? copy.empty.theirRead : copy.empty.theirWant}
          </p>
        )}
      </section>
    </div>
  )
}

const PAGE = 24

function ShelfGrid({ items, showRating }: { items: FriendShelfItem[]; showRating: boolean }) {
  const [shown, setShown] = useState(PAGE)
  return (
    <>
      <ul className="grid grid-cols-3 gap-3" data-testid="friend-shelf">
        {items.slice(0, shown).map((b) => (
          <li key={b.book_id}>
            <Link to={`/book/${b.book_id}`} className="flex flex-col gap-1">
              <BookCover book={b.book} className="w-full" />
              <span className="font-book line-clamp-2 text-xs font-semibold leading-tight">
                {b.book.title}
              </span>
              {showRating && b.rating ? <StarRating size="sm" value={b.rating} /> : null}
            </Link>
          </li>
        ))}
      </ul>
      {items.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + PAGE)}
          className="self-center rounded-full px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50"
        >
          Show more ({items.length - shown})
        </button>
      )}
    </>
  )
}
