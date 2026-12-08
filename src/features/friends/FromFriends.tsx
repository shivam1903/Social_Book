import { Send, Users } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router'
import { useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import { timeAgo } from '@/features/feed/api'
import { useMarkRecsSeen, useReceivedRecs } from './recs'
import { copy } from '@/copy'

/** Books your friends recommended to you, newest first, with their note and where the book is now. */
export function FromFriends() {
  const { data = [], isPending } = useReceivedRecs()
  const { data: shelf = [] } = useShelf()
  const markSeen = useMarkRecsSeen()
  const unseen = data.some((r) => !r.seen_at)
  const status = new Map(shelf.map((s) => [s.book_id, s.status]))

  // Opening the list counts as seeing them (clears the bell's count).
  useEffect(() => {
    if (unseen && !markSeen.isPending) markSeen.mutate()
  }, [unseen, markSeen])

  if (isPending)
    return (
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-stone-200" />
        ))}
      </div>
    )
  if (!data.length)
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-stone-200 bg-surface p-6 text-center text-stone-600">
        <Users className="size-6 text-brand-600" aria-hidden />
        <p>{copy.empty.fromFriends}</p>
        <p className="text-sm">
          When a friend passes you a book, it lands here and on your Want to read shelf.{' '}
          <Link to="/people" className="font-medium text-brand-600">
            Find friends
          </Link>
        </p>
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {data.map((r) => {
          const s = status.get(r.book_id)
          const who = r.from?.display_name ?? r.from?.username ?? 'A friend'
          return (
            <li
              key={r.id}
              className="flex gap-3 rounded-2xl border border-stone-200 bg-surface p-3"
              data-testid="received-rec"
            >
              {r.book && (
                <Link to={`/book/${r.book_id}`} className="shrink-0">
                  <BookCover book={r.book} className="w-14" />
                </Link>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  {r.from?.username ? (
                    <Link to={`/u/${r.from.username}`} className="font-semibold">
                      {who}
                    </Link>
                  ) : (
                    <span className="font-semibold">{who}</span>
                  )}{' '}
                  <span className="text-stone-500">recommended, {timeAgo(r.created_at)}</span>
                </p>
                <Link
                  to={`/book/${r.book_id}`}
                  className="font-book mt-0.5 line-clamp-2 font-semibold leading-snug"
                >
                  {r.book?.title}
                </Link>
                <p className="truncate text-sm text-stone-500">{r.book?.authors.join(', ')}</p>
                {r.note && <p className="mt-1 text-sm italic text-stone-700">“{r.note}”</p>}
                <p className="mt-1.5 text-xs">
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
                    {s ? `On ${SHELF_LABELS[s]}` : 'Not on your shelves'}
                  </span>
                </p>
              </div>
            </li>
          )
        })}
      </ul>
      <Link
        to="/profile/sent"
        className="flex items-center justify-center gap-1.5 py-2 text-sm font-medium text-brand-600"
      >
        <Send className="size-4" aria-hidden /> Books you’ve sent
      </Link>
    </div>
  )
}
