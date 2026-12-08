import { ArrowLeft } from 'lucide-react'
import { Link, NavLink, useParams } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/features/auth/AuthProvider'
import { useFollowList, useProfileByUsername, type FollowKind } from '@/features/friends/api'
import { FollowButton } from '@/features/friends/FollowButton'
import { cn } from '@/lib/utils'

/** Followers or Following for you (/profile/...) or another reader (/u/:username/...). */
export function FollowList({ kind }: { kind: FollowKind }) {
  const { username } = useParams()
  const { session, profile: me } = useAuth()
  const other = useProfileByUsername(username)
  const person = username ? other.data : me
  const base = username ? `/u/${username}` : '/profile'
  const { data: people, isPending, isFetching } = useFollowList(person?.id ?? undefined, kind)
  const name = username ? (person?.display_name ?? person?.username ?? username) : 'You'

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link to={base} aria-label="Back to profile" className="-ml-2 rounded-full p-2 hover:bg-stone-100">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="truncate text-xl font-bold">{name}</h1>
      </div>
      <nav aria-label="Followers and following" className="grid grid-cols-2 rounded-full bg-stone-100 p-1">
        {(['followers', 'following'] as const).map((k) => (
          <NavLink
            key={k}
            to={`${base}/${k}`}
            replace
            className={({ isActive }) =>
              cn(
                'rounded-full py-1.5 text-center text-sm font-medium',
                isActive ? 'bg-surface text-stone-900 shadow-sm' : 'text-stone-500',
              )
            }
          >
            {k === 'followers' ? 'Followers' : 'Following'}
          </NavLink>
        ))}
      </nav>
      {/* An empty cached list may be out of date (you just followed someone): wait for the refetch. */}
      {isPending || !person || (isFetching && !people?.length) ? (
        <p className="text-stone-500">Taking the register…</p>
      ) : people?.length ? (
        <ul
          className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface px-4"
          data-testid="follow-list"
        >
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Link
                to={p.id === session?.user.id ? '/profile' : `/u/${p.username}`}
                className="flex min-w-0 flex-1 items-center gap-3"
              >
                <Avatar name={p.display_name ?? p.username} url={p.avatar_url} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.display_name ?? p.username}</span>
                  <span className="block truncate text-sm text-stone-500">@{p.username}</span>
                </span>
              </Link>
              {p.id !== session?.user.id && <FollowButton userId={p.id} />}
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-stone-500">
          <p>
            {kind === 'followers'
              ? username
                ? 'No followers yet. A quiet corner of the library.'
                : 'No followers yet. Every great author started with zero.'
              : username
                ? 'Not following anyone yet. A lone reader.'
                : 'You’re not following anyone yet. Reading is better with company.'}
          </p>
          {!username && (
            <Link to="/people" className="font-medium text-brand-700">
              Find friends
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
