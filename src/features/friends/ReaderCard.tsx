import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { SocialLinks } from '@/features/profile/socials'
import { supabase } from '@/lib/supabase'
import type { PublicProfile } from '@/types/app'
import { FollowButton } from './FollowButton'

export type ReaderStats = {
  user_id: string
  books_read: number
  followers: number
  covers: { id: string; title: string; cover_url: string }[]
}

/** Read counts, followers and recent covers for a set of readers, in one call. */
export function useReaderCards(ids: string[]) {
  const key = [...ids].sort().join(',')
  return useQuery({
    queryKey: ['reader-cards', key],
    enabled: ids.length > 0,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('reader_cards', { p_ids: ids })
      if (error) throw error
      return new Map((data as ReaderStats[]).map((r) => [r.user_id, r]))
    },
  })
}

/** A reader to follow: what they've been reading (as a strip of covers), bio, links and counts. */
export function ReaderCard({ person, stats }: { person: PublicProfile; stats?: ReaderStats }) {
  const name = person.display_name ?? person.username
  const covers = stats?.covers ?? []
  return (
    <li
      className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-surface p-3"
      data-testid="reader-card"
    >
      {covers.length > 0 && (
        <Link
          to={`/u/${person.username}`}
          aria-label={`${name}'s recent books`}
          className="-mx-1 flex gap-1.5 overflow-hidden"
        >
          {covers.slice(0, 7).map((c) => (
            <img
              key={c.id}
              src={c.cover_url}
              alt={c.title}
              loading="lazy"
              className="aspect-[2/3] w-[calc((100%-2.25rem)/7)] min-w-0 shrink-0 rounded-md bg-stone-100 object-cover shadow-sm"
            />
          ))}
        </Link>
      )}
      <div className="flex items-center gap-3">
        <Link to={`/u/${person.username}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={name} url={person.avatar_url} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{name}</span>
            <span className="block truncate text-xs text-stone-500">
              @{person.username}
              {stats && (
                <>
                  {' · '}
                  {stats.books_read} read · {stats.followers}{' '}
                  {stats.followers === 1 ? 'follower' : 'followers'}
                </>
              )}
            </span>
          </span>
        </Link>
        <FollowButton userId={person.id} />
      </div>
      {(person.bio || person.x_handle || person.instagram_handle || person.linkedin_handle) && (
        <div className="-mt-1 flex items-start justify-between gap-2">
          {person.bio ? <p className="line-clamp-2 text-sm text-stone-600">{person.bio}</p> : <span />}
          <SocialLinks profile={person} />
        </div>
      )}
    </li>
  )
}

/** Readers whose books you can see first, so the list opens with something to look at. */
export function byShelfShown<T extends { id: string }>(
  people: T[],
  stats: Map<string, ReaderStats> | undefined,
): T[] {
  if (!stats) return people
  return [...people].sort(
    (a, b) => (stats.get(b.id)?.covers.length ?? 0) - (stats.get(a.id)?.covers.length ?? 0),
  )
}
