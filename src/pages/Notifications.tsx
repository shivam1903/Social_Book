import { useEffect } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BookCover } from '@/features/books/BookCover'
import { FollowButton } from '@/features/friends/FollowButton'
import { timeAgo } from '@/features/feed/api'
import { useMarkRecsSeen, useNewFollowers, useReceivedRecs } from '@/features/friends/recs'
import { cn } from '@/lib/utils'

export function Notifications() {
  const { data = [], isPending: recsPending } = useReceivedRecs()
  const { data: followers, isPending: followsPending } = useNewFollowers()
  const markSeen = useMarkRecsSeen()
  const hasUnseen = data.some((r) => !r.seen_at) || followers.some((f) => f.unread)
  const isPending = recsPending || followsPending
  // Recommendations and new followers together, newest first.
  const items = [
    ...data.map((r) => ({ kind: 'rec' as const, at: r.created_at, rec: r })),
    ...followers.map((f) => ({ kind: 'follow' as const, at: f.followed_at ?? '', follow: f })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  useEffect(() => {
    if (hasUnseen) {
      const t = setTimeout(() => markSeen.mutate(), 1500)
      return () => clearTimeout(t)
    }
  }, [hasUnseen]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Notifications</h1>
      {isPending && <p className="text-stone-500">Checking the returns slot…</p>}
      {!isPending && items.length === 0 && (
        <div className="rounded-2xl border border-stone-200 bg-surface p-6 text-center">
          <p className="font-book text-lg font-semibold">No letters in the book drop</p>
          <p className="mt-1 text-sm text-stone-500">
            When a reader follows you or a friend slips you a book, you’ll find the note here.
          </p>
          <Link to="/people" className="mt-3 inline-block text-sm font-medium text-brand-600">
            Find friends
          </Link>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          if (item.kind === 'follow') {
            const f = item.follow
            return (
              <li
                key={`f-${f.id}`}
                data-testid="follow-notification"
                className={cn(
                  'flex items-center gap-3 rounded-2xl border bg-surface p-3',
                  f.unread ? 'border-brand-200 bg-brand-50/40' : 'border-stone-200',
                )}
              >
                <Link to={`/u/${f.username}`} className="shrink-0">
                  <Avatar name={f.display_name ?? f.username} url={f.avatar_url} className="size-12" />
                </Link>
                <div className="min-w-0 flex-1 text-sm">
                  <p>
                    <Link to={`/u/${f.username}`} className="font-semibold">
                      {f.display_name ?? f.username}
                    </Link>{' '}
                    started following you
                  </p>
                  <p className="mt-1 text-xs text-stone-500">{timeAgo(item.at)}</p>
                </div>
                <FollowButton userId={f.id} />
              </li>
            )
          }
          const r = item.rec
          return (
            <li
              key={r.id}
              className={cn(
                'relative flex gap-3 rounded-2xl border bg-surface p-3',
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
          )
        })}
      </ul>
    </section>
  )
}
