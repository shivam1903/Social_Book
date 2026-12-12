import { BookPlus, ChevronRight, Gift, Pencil, Send, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProfileStats } from '@/features/friends/api'
import { StatGrid } from '@/features/friends/StatGrid'
import { GoalCard } from '@/features/profile/GoalCard'
import { useMyLogs, useMyStreak, useRecentLogs } from '@/features/logs/api'
import { LogList } from '@/features/logs/LogList'
import { useShelf } from '@/features/books/api'
import { Heatmap } from '@/features/logs/Heatmap'
import { FollowCounts } from '@/features/friends/FollowCounts'
import { SocialLinks } from '@/features/profile/socials'
import { copy } from '@/copy'
import { LegalLinks } from '@/pages/Legal'
import { ThemeToggle } from '@/features/profile/Appearance'

export function Profile() {
  const { profile, session, signOut } = useAuth()
  const { data: streak } = useMyStreak()
  const { data: stats } = useProfileStats(session?.user.id)
  const { data: logs = [] } = useRecentLogs()
  const { data: shelf = [] } = useShelf()
  const { data: mine } = useMyLogs(5)
  const name = profile?.display_name ?? profile?.username ?? 'You'
  const taste = [...(profile?.genres ?? []), ...(profile?.moods ?? [])]

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Avatar name={name} url={profile?.avatar_url} className="size-16 text-2xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[1.9rem] leading-tight font-extrabold">{name}</h1>
          <p className="truncate text-sm text-stone-500">@{profile?.username}</p>
          <FollowCounts base="/profile" stats={stats} />
        </div>
        <ThemeToggle />
      </div>
      {(profile?.bio || profile?.x_handle || profile?.instagram_handle || profile?.linkedin_handle) && (
        <div className="-mt-2 flex flex-col gap-1">
          {profile?.bio && <p className="text-sm text-stone-700">{profile.bio}</p>}
          {profile && <SocialLinks profile={profile} />}
        </div>
      )}

      <StatGrid stats={stats} />
      <GoalCard booksThisYear={stats?.books_this_year} />

      <div className="rounded-2xl border border-stone-200 bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-extrabold">Last 12 weeks</h2>
          <p className="text-sm text-stone-500">
            Best streak{' '}
            <span className="font-semibold tabular-nums text-stone-800">{streak?.best_streak ?? 0}</span>
          </p>
        </div>
        <div className="mt-3">
          <Heatmap logs={logs} timeZone={profile?.time_zone ?? 'UTC'} finished={shelf} />
        </div>
        <p className="mt-2 text-center text-xs text-stone-500">{copy.hints.heatmap}</p>
      </div>

      <section aria-labelledby="your-logs" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 id="your-logs" className="font-extrabold">
            Your logs
          </h2>
          {mine?.more && (
            <Link to="/profile/logs" className="text-sm font-medium text-brand-700">
              See all
            </Link>
          )}
        </div>
        <LogList logs={mine?.logs ?? []} />
      </section>

      <div className="flex flex-col gap-2">
        <h2 className="font-extrabold">Your taste</h2>
        {taste.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {taste.map((t) => (
              <li key={t} className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700">
                {t}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">{copy.empty.genres}</p>
        )}
      </div>

      <nav
        aria-label="Profile"
        className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface"
      >
        {[
          { to: '/profile/edit', icon: Pencil, label: 'Edit profile' },
          { to: '/add-past', icon: BookPlus, label: 'Add books you’ve read' },
          { to: '/for-you?tab=friends', icon: Gift, label: 'Recommended by friends' },
          { to: '/profile/sent', icon: Send, label: 'Sent recommendations' },
          { to: '/people', icon: UserPlus, label: 'Find friends' },
        ].map(({ to, icon: Icon, label }) => (
          <Link key={to} to={to} className="flex items-center gap-3 px-4 py-3">
            <Icon className="size-5 text-brand-600" aria-hidden />
            <span className="flex-1 font-medium">{label}</span>
            <ChevronRight className="size-5 text-stone-400" aria-hidden />
          </Link>
        ))}
      </nav>

      <div className="flex flex-col items-center gap-1">
        <Button variant="ghost" onClick={signOut}>
          Sign out
        </Button>
        <p className="text-xs text-stone-400">{session?.user.email}</p>
        <LegalLinks className="mt-2" />
      </div>
    </section>
  )
}
