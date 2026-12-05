import { Flame } from 'lucide-react'
import { Navigate, useParams } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/features/auth/AuthProvider'
import { FeedList } from '@/features/feed/FeedList'
import { useMyFollows, useProfileByUsername, useProfileStats } from '@/features/friends/api'
import { FollowButton } from '@/features/friends/FollowButton'

export function UserProfile() {
  const { username } = useParams()
  const { session } = useAuth()
  const { data: person, isPending } = useProfileByUsername(username)
  const { data: stats } = useProfileStats(person?.id)
  const { data: follows } = useMyFollows()

  if (isPending) return <p className="text-stone-500">Loading…</p>
  if (!person) return <p>No reader called @{username}.</p>
  if (person.id === session?.user.id) return <Navigate to="/profile" replace />

  const canSee = follows?.following.has(person.id)
  const name = person.display_name ?? person.username

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} url={person.avatar_url} className="size-14 text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{name}</h1>
          <p className="text-sm text-stone-500">@{person.username}</p>
        </div>
        <FollowButton userId={person.id} />
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-white p-4 text-center shadow-sm">
        <div>
          <dt className="text-xs text-stone-500">Books this year</dt>
          <dd className="text-2xl font-bold">{stats?.books_this_year ?? '–'}</dd>
        </div>
        <div>
          <dt className="text-xs text-stone-500">Pages this month</dt>
          <dd className="text-2xl font-bold">{stats?.pages_this_month ?? '–'}</dd>
        </div>
        <div>
          <dt className="text-xs text-stone-500">Streak</dt>
          <dd className="flex items-center justify-center gap-1 text-2xl font-bold text-brand-600">
            <Flame className="size-5" aria-hidden />
            {stats?.current_streak ?? '–'}
          </dd>
        </div>
      </dl>
      <p className="text-sm text-stone-500">
        {stats?.followers ?? 0} followers · {stats?.following ?? 0} following
      </p>
      {canSee ? (
        <FeedList
          authorId={person.id}
          empty={<p className="text-center text-stone-500">No activity yet.</p>}
        />
      ) : (
        <p className="rounded-2xl bg-white p-4 text-center text-stone-600 shadow-sm">
          Follow {name} to see their reading.
        </p>
      )}
    </section>
  )
}
