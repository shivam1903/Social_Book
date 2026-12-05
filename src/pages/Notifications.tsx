import { useEffect } from 'react'
import { Link } from 'react-router'
import { BookCover } from '@/features/books/BookCover'
import { timeAgo } from '@/features/feed/api'
import { useMarkRecsSeen, useReceivedRecs } from '@/features/friends/recs'
import { cn } from '@/lib/utils'

export function Notifications() {
  const { data = [], isPending } = useReceivedRecs()
  const markSeen = useMarkRecsSeen()
  const hasUnseen = data.some((r) => !r.seen_at)

  useEffect(() => {
    if (hasUnseen) {
      const t = setTimeout(() => markSeen.mutate(), 1500)
      return () => clearTimeout(t)
    }
  }, [hasUnseen]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Notifications</h1>
      {isPending && <p className="text-stone-500">Loading…</p>}
      {!isPending && data.length === 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center">
          <p className="font-book text-lg font-semibold">Nothing here yet</p>
          <p className="mt-1 text-sm text-stone-500">When a friend sends you a book, it shows up here.</p>
          <Link to="/people" className="mt-3 inline-block text-sm font-medium text-brand-600">
            Find friends
          </Link>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {data.map((r) => (
          <li
            key={r.id}
            className={cn(
              'relative flex gap-3 rounded-2xl border bg-white p-3',
              r.seen_at ? 'border-stone-200' : 'border-brand-200 bg-brand-50/40',
            )}
          >
            {r.book && (
              <Link to={`/book/${r.book_id}`} className="shrink-0">
                <BookCover book={r.book} className="w-12" />
              </Link>
            )}
            <div className="min-w-0 text-sm">
              <p>
                <Link to={`/u/${r.from?.username}`} className="font-semibold">
                  {r.from?.display_name ?? r.from?.username}
                </Link>{' '}
                recommended <span className="font-book font-semibold">{r.book?.title}</span>
              </p>
              {r.note && (
                <p className="font-book mt-1.5 border-l-2 border-mark-400 pl-2 italic text-stone-700">
                  “{r.note}”
                </p>
              )}
              <p className="mt-1 text-xs text-stone-500">Added to Want to read, {timeAgo(r.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
