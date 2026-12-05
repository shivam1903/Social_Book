import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMyStreak, useRecentLogs } from '@/features/logs/api'
import { Heatmap } from '@/features/logs/Heatmap'

export function Profile() {
  const { profile, session, signOut } = useAuth()
  const { data: streak } = useMyStreak()
  const { data: logs = [] } = useRecentLogs()
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">{profile?.display_name ?? 'Profile'}</h1>
        <p className="text-stone-500">@{profile?.username}</p>
        <p className="text-sm text-stone-500">{session?.user.email}</p>
      </div>
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div>
            <p className="text-3xl font-bold text-brand-600" data-testid="current-streak">
              {streak?.current_streak ?? 0}
            </p>
            <p className="text-xs text-stone-500">day streak</p>
          </div>
          <div>
            <p className="text-3xl font-bold">{streak?.best_streak ?? 0}</p>
            <p className="text-xs text-stone-500">best streak</p>
          </div>
        </div>
        <div className="mt-4 flex justify-center">
          <Heatmap logs={logs} timeZone={profile?.time_zone ?? 'UTC'} />
        </div>
      </div>
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Your taste</h2>
        <p className="mt-1 text-sm text-stone-600">{profile?.genres.join(', ') || 'No genres yet'}</p>
        <p className="text-sm text-stone-600">{profile?.moods.join(', ')}</p>
        <Link to="/profile/taste" className="mt-3 inline-block text-sm font-medium text-brand-600">
          Edit taste
        </Link>
      </div>
      <Link to="/profile/sent" className="rounded-2xl bg-white p-4 font-medium shadow-sm">
        Sent recommendations →
      </Link>
      <Button variant="outline" onClick={signOut}>
        Sign out
      </Button>
    </section>
  )
}
