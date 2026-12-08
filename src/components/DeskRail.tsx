import { Link, useLocation } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { useShelf } from '@/features/books/api'
import { useSuggestedReaders } from '@/features/feed/discoverApi'
import { useProfileStats } from '@/features/friends/api'
import { FollowButton } from '@/features/friends/FollowButton'
import { Heatmap } from '@/features/logs/Heatmap'
import { useMyStreak, useRecentLogs } from '@/features/logs/api'
import { GoalCard } from '@/features/profile/GoalCard'
import { FriendsReading, NowReading, PopularHere, QuoteOfTheDay } from '@/components/DeskExtras'

/** The laptop's right-hand column: your goal, your last 12 weeks, and readers to follow. */
export function DeskRail() {
  const { profile, session } = useAuth()
  const { data: stats } = useProfileStats(session?.user.id)
  const { data: logs = [] } = useRecentLogs()
  const { data: shelf = [] } = useShelf()
  const { data: streak } = useMyStreak()
  const readers = useSuggestedReaders()
  // The Find friends page already lists these readers; don't show them twice.
  const onPeople = useLocation().pathname.startsWith('/people')
  return (
    <div className="flex flex-col gap-4">
      <NowReading shelf={shelf} logs={logs} />
      <GoalCard booksThisYear={stats?.books_this_year} />
      <section className="rounded-[var(--radius-card)] border border-stone-200 bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-extrabold">Last 12 weeks</h2>
          <p className="text-sm text-stone-500">
            Best streak <span className="font-bold text-stone-800">{streak?.best_streak ?? 0}</span>
          </p>
        </div>
        <div className="mt-3">
          <Heatmap logs={logs} timeZone={profile?.time_zone ?? 'UTC'} finished={shelf} />
        </div>
      </section>
      <QuoteOfTheDay />
      <FriendsReading />
      <PopularHere />
      {!onPeople && (readers.data?.length ?? 0) > 0 && (
        <section className="rounded-[var(--radius-card)] border border-stone-200 bg-surface p-4">
          <h2 className="font-extrabold">{copy.social.tasteTwins}</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {readers.data!.slice(0, 4).map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <Link to={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-2">
                  <Avatar name={p.display_name ?? p.username} url={p.avatar_url} className="size-9" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {p.display_name ?? p.username}
                    </span>
                    <span className="block truncate text-xs text-stone-500">@{p.username}</span>
                  </span>
                </Link>
                <FollowButton userId={p.id} />
              </li>
            ))}
          </ul>
          <Link to="/people" className="mt-3 block text-sm font-semibold text-brand-700">
            {copy.social.bookClub}
          </Link>
        </section>
      )}
    </div>
  )
}
