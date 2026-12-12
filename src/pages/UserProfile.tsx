import { Send } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/features/auth/AuthProvider'
import { FeedList } from '@/features/feed/FeedList'
import { useMyFollows, useProfileByUsername, useProfileStats } from '@/features/friends/api'
import { FollowButton } from '@/features/friends/FollowButton'
import { StatGrid } from '@/features/friends/StatGrid'
import { FollowCounts } from '@/features/friends/FollowCounts'
import { useFriendShelf } from '@/features/friends/api'
import { FriendShelves } from '@/features/friends/FriendShelves'
import { RecommendToFriend } from '@/features/friends/RecommendToFriend'
import { useLists } from '@/features/lists/api'
import { ListCard } from '@/features/lists/ListCard'
import { SocialLinks } from '@/features/profile/socials'
import { copy } from '@/copy'

export function UserProfile() {
  const { username } = useParams()
  const { session } = useAuth()
  const { data: person, isPending } = useProfileByUsername(username)
  const { data: stats } = useProfileStats(person?.id)
  const { data: follows } = useMyFollows()
  const [recOpen, setRecOpen] = useState(false)
  const [sent, setSent] = useState<string | null>(null)

  if (isPending) return <p className="text-stone-500">{copy.loading.reader}</p>
  if (!person) return <p>No reader called @{username}.</p>
  if (person.id === session?.user.id) return <Navigate to="/profile" replace />

  const canSee = follows?.following.has(person.id)
  // Same rule as Recommend on a book page: only friends who follow you back.
  const mutual = Boolean(canSee && follows?.followers.has(person.id))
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
      {person.bio && <p className="-mt-2 text-sm text-stone-700">{person.bio}</p>}
      <SocialLinks profile={person} />
      {mutual && (
        <button
          type="button"
          onClick={() => {
            setSent(null)
            setRecOpen(true)
          }}
          className="flex h-10 items-center justify-center gap-2 rounded-full border border-stone-300 px-4 text-sm font-semibold text-brand-700 hover:bg-stone-100 mid:self-start"
        >
          <Send className="size-4" aria-hidden /> Recommend a book
        </button>
      )}
      {sent && (
        <p role="status" className="-mt-2 text-center text-sm text-green-800 mid:text-left">
          Sent “{sent}” to {name}. It’s on their reading list and in their notifications.
        </p>
      )}
      {recOpen && (
        <RecommendToFriend
          friend={{ id: person.id, name }}
          onClose={(title) => {
            setRecOpen(false)
            if (title) setSent(title)
          }}
        />
      )}
      <StatGrid stats={stats} />
      <FollowCounts base={`/u/${person.username}`} stats={stats} />
      {canSee ? (
        <>
          <FriendShelves userId={person.id} name={name} />
          <TheirLists userId={person.id} />
          <h2 className="-mb-2 font-extrabold">Activity</h2>
          <FeedList
            authorId={person.id}
            empty={<p className="text-center text-stone-500">{copy.empty.readerActivity}</p>}
          />
        </>
      ) : (
        <>
          <p className="rounded-2xl border border-stone-200 bg-surface p-4 text-center text-stone-600">
            Follow {name} to see their activity and the books they share with followers.
          </p>
          {/* Books they share with everyone. */}
          <PublicShelves userId={person.id} name={name} />
          <TheirLists userId={person.id} />
        </>
      )}
    </section>
  )
}

/** A non-follower sees only the books shared with everyone, and nothing when there are none. */
function PublicShelves({ userId, name }: { userId: string; name: string }) {
  const { data = [] } = useFriendShelf(userId)
  return data.length ? <FriendShelves userId={userId} name={name} /> : null
}

/** The lists they share with you; nothing when there are none. */
function TheirLists({ userId }: { userId: string }) {
  const { data = [] } = useLists(userId)
  if (data.length === 0) return null
  return (
    <>
      <h2 className="-mb-2 font-extrabold">Lists</h2>
      <ul className="flex flex-col gap-3 mid:grid mid:grid-cols-2">
        {data.map((l) => (
          <ListCard key={l.id} list={l} />
        ))}
      </ul>
    </>
  )
}
