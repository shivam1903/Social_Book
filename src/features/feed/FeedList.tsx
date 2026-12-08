import { useEffect, useRef, useState } from 'react'
import { useFeed } from './api'
import { CommentsSheet } from './CommentsSheet'
import { PostCard } from './PostCard'

export function FeedList({
  authorId,
  empty,
  before,
}: {
  authorId?: string
  empty: React.ReactNode
  /** Shown above the posts when there are some. */
  before?: React.ReactNode
}) {
  const feed = useFeed(authorId)
  const [commentsFor, setCommentsFor] = useState<string | null>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed

  // Infinite scroll: load the next 20 when the sentinel comes into view.
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasNextPage) return
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isFetchingNextPage) fetchNextPage()
    })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  if (feed.isPending)
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-stone-200" />
        ))}
      </div>
    )
  if (feed.error) return <p className="text-red-700">The feed slipped behind the shelf. Pull to try again.</p>

  const posts = feed.data.pages.flat()
  if (posts.length === 0) return <>{empty}</>

  return (
    <>
      {before}
      <div className="flex flex-col gap-3">
        {posts.map((p) => (
          <PostCard key={p.id} post={p} onComments={setCommentsFor} />
        ))}
      </div>
      <div ref={sentinel} className="h-8" />
      {isFetchingNextPage && <p className="text-center text-sm text-stone-500">Fetching the next chapter…</p>}
      {commentsFor && <CommentsSheet postId={commentsFor} onClose={() => setCommentsFor(null)} />}
    </>
  )
}
