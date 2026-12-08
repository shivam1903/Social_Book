import { Flame } from 'lucide-react'
import { Link } from 'react-router'
import { Highlight } from '@/components/ui/highlight'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMyStreak, useRecentLogs } from '@/features/logs/api'
import { localDateString } from '@/features/logs/heatmapData'
import { useFeed } from './api'

function greeting(hour: number): string {
  if (hour < 5) return copy.feed.greetings.late
  if (hour < 12) return copy.feed.greetings.morning
  if (hour < 17) return copy.feed.greetings.afternoon
  return copy.feed.greetings.evening
}

/** Top of the feed: today's streak card, then a greeting and what friends read today. */
export function FeedHeader() {
  const { profile, session } = useAuth()
  const { data: streak } = useMyStreak()
  const { data: logs = [] } = useRecentLogs()
  const feed = useFeed()
  const tz = profile?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const today = localDateString(new Date(), tz)
  const loggedToday = logs.some((l) => l.log_date === today)
  const days = streak?.current_streak ?? 0
  const friendPages = (feed.data?.pages.flat() ?? [])
    .filter(
      (p) => p.kind === 'log' && p.author.id !== session?.user.id && p.log?.log_date === today && p.log.pages,
    )
    .reduce((sum, p) => sum + (p.log?.pages ?? 0), 0)
  const first = (profile?.display_name ?? profile?.username ?? '').split(' ')[0]

  return (
    <div className="flex flex-col gap-4">
      <div
        className="flex items-center gap-3 rounded-[var(--radius-card)] border border-stone-200 bg-surface p-3"
        data-testid="streak-card"
      >
        <span className="flex size-12 shrink-0 -rotate-6 items-center justify-center rounded-2xl bg-coral text-ink shadow-sm">
          <Flame className="size-7 fill-ink/15" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-book font-extrabold leading-tight">
            {days > 0 ? copy.streak.title(days) : copy.streak.start}
          </p>
          <p className="text-xs text-stone-500">
            {loggedToday
              ? copy.streak.done
              : days > 0
                ? copy.streak.helper(days + 1)
                : copy.streak.startHelper}
          </p>
        </div>
        {!loggedToday && (
          <Link
            to="/log"
            aria-label="Log today’s reading"
            className="shrink-0 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-on-primary"
          >
            Log
          </Link>
        )}
      </div>
      <div>
        <p className="text-sm text-stone-500">
          {greeting(new Date().getHours())}
          {first && `, ${first}`}
        </p>
        <h1 className="mt-0.5 text-[1.9rem] leading-[1.15] font-extrabold">
          {friendPages > 0 ? (
            <>
              {copy.feed.headlinePre} <Highlight>{friendPages} pages</Highlight> {copy.feed.headlinePost}
            </>
          ) : (
            copy.feed.headlineQuiet
          )}
        </h1>
      </div>
    </div>
  )
}
