import { useEffect } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BookCover } from '@/features/books/BookCover'
import { FollowButton } from '@/features/friends/FollowButton'
import { timeAgo } from '@/features/feed/api'
import { useMarkRecsSeen, useNewFollowers, useProgressNotes, useReceivedRecs } from '@/features/friends/recs'
import { cn } from '@/lib/utils'
import { copy } from '@/copy'
import { EmptyState } from '@/components/EmptyState'

export function Notifications() {
  const { data = [], isPending: recsPending } = useReceivedRecs()
  const { data: followers, isPending: followsPending } = useNewFollowers()
  const { data: notes } = useProgressNotes()
  const markSeen = useMarkRecsSeen()
  const hasUnseen =
    data.some((r) => !r.seen_at) || followers.some((f) => f.unread) || notes.some((n) => n.unread)
  const isPending = recsPending || followsPending
  // Recommendations and new followers together, newest first.
  const items = [
    ...data.map((r) => ({ kind: 'rec' as const, at: r.created_at, rec: r })),
    ...followers.map((f) => ({ kind: 'follow' as const, at: f.followed_at ?? '', follow: f })),
    ...notes.map((n) => ({ kind: 'progress' as const, at: n.created_at, note: n })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  useEffect(() => {
    if (hasUnseen) {
      const t = setTimeout(() => markSeen.mutate(), 1500)
      return () => clearTimeout(t)
    }
  }, [hasUnseen]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-[1.9rem] leading-tight font-extrabold">Notifications</h1>
      {isPending && <p className="text-stone-500">{copy.loading.notifications}</p>}
      {!isPending && items.length === 0 && (
        <EmptyState
          title={copy.empty.notificationsTitle}
          sticker="no post"
          actions={
            <Link
              to="/people"
              className="rounded-full bg-brand-600 py-3 text-center font-bold text-on-primary"
            >
              Find friends
            </Link>
          }
        >
          {copy.empty.notifications}
        </EmptyState>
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
          if (item.kind === 'progress') {
            const n = item.note
            const name = n.author.display_name ?? n.author.username
            return (
              <li
                key={`p-${n.id}`}
                data-testid="progress-notification"
                className={cn(
                  'flex items-center gap-3 rounded-2xl border bg-surface p-3',
                  n.unread ? 'border-brand-200 bg-brand-50/40' : 'border-stone-200',
                )}
              >
                <Link to={`/book/${n.book.id}`} className="shrink-0">
                  <BookCover book={n.book} className="w-12" />
                </Link>
                <div className="min-w-0 flex-1 text-sm">
                  <p>
                    <Link to={`/u/${n.author.username}`} className="font-semibold">
                      {name}
                    </Link>{' '}
                    {n.kind === 'half' ? copy.bookmark.halfway : copy.bookmark.finishedNote}{' '}
                    <Link to={`/book/${n.book.id}`} className="font-book font-semibold">
                      {n.book.title}
                    </Link>
                  </p>
                  <p className="mt-1 text-xs text-stone-500">{timeAgo(n.created_at)}</p>
                </div>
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
