import { Link } from 'react-router'
import { BookCover } from '@/features/books/BookCover'
import { timeAgo } from '@/features/feed/api'
import { REC_STATUS_LABEL, useSentRecs } from '@/features/friends/recs'

export function SentRecs() {
  const { data = [], isPending } = useSentRecs()
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Sent recommendations</h1>
      {isPending && <p className="text-stone-500">Checking the outgoing post…</p>}
      {!isPending && data.length === 0 && (
        <p className="text-stone-500">
          No books passed along yet. Open any book and tap Recommend to slip it to a friend.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {data.map((r) => (
          <li
            key={r.id}
            className="flex gap-3 rounded-2xl border border-stone-200 bg-surface p-3"
            data-testid="sent-rec"
          >
            {r.book && (
              <Link to={`/book/${r.book_id}`} className="shrink-0">
                <BookCover book={r.book} className="w-12" />
              </Link>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-book font-semibold">{r.book?.title}</p>
              <p className="text-stone-600">to {r.to?.display_name ?? r.to?.username}</p>
              <p className="text-xs text-stone-500">{timeAgo(r.created_at)}</p>
            </div>
            <span className="self-center rounded-full bg-stone-100 px-2 py-1 text-xs font-medium">
              {REC_STATUS_LABEL[r.status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
