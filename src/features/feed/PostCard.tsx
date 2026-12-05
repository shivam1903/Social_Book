import { Heart, MessageCircle } from 'lucide-react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BookCover } from '@/features/books/BookCover'
import { cn } from '@/lib/utils'
import type { FeedPost } from '@/types/app'
import { timeAgo, useQuoteImage, useToggleKudos } from './api'

function headline(p: FeedPost): string {
  switch (p.kind) {
    case 'log': {
      const amount = p.log?.pages ? `${p.log.pages} pages` : `${p.log?.minutes ?? 0} minutes`
      return `read ${amount} of`
    }
    case 'finished':
      return 'finished'
    case 'quote':
      return 'shared a quote from'
    case 'recommended':
      return 'recommended'
  }
}

function QuoteImage({ path }: { path: string }) {
  const { data: url } = useQuoteImage(path)
  return url ? (
    <img src={url} alt="Quote photo" loading="lazy" className="mt-3 w-full rounded-xl" />
  ) : (
    <div className="mt-3 aspect-[4/3] w-full animate-pulse rounded-xl bg-stone-200" />
  )
}

export function PostCard({ post, onComments }: { post: FeedPost; onComments: (id: string) => void }) {
  const kudos = useToggleKudos()
  const name = post.author.display_name ?? post.author.username
  return (
    <article className="rounded-2xl bg-white p-4 shadow-sm" data-testid="post">
      <header className="flex items-center gap-3">
        <Link to={`/u/${post.author.username}`}>
          <Avatar name={name} url={post.author.avatar_url} />
        </Link>
        <div className="min-w-0 flex-1 text-sm">
          <p>
            <Link to={`/u/${post.author.username}`} className="font-semibold">
              {name}
            </Link>{' '}
            <span className="text-stone-600">{headline(post)}</span>
          </p>
          <p className="text-xs text-stone-500">{timeAgo(post.created_at)}</p>
        </div>
      </header>

      {post.book && (
        <Link to={`/book/${post.book.id}`} className="mt-3 flex items-center gap-3">
          <BookCover book={post.book} className="w-12 shrink-0" />
          <span className="min-w-0">
            <span className="line-clamp-2 font-medium">{post.book.title}</span>
            <span className="block truncate text-sm text-stone-500">{post.book.authors.join(', ')}</span>
          </span>
        </Link>
      )}

      {post.quote?.image_path && <QuoteImage path={post.quote.image_path} />}
      {post.quote?.text && (
        <blockquote className="mt-3 border-l-4 border-brand-500 pl-3 italic text-stone-700">
          {post.quote.text}
          {post.quote.page && <span className="not-italic text-stone-500"> (p. {post.quote.page})</span>}
        </blockquote>
      )}
      {(post.log?.note || post.caption) && post.kind !== 'quote' && (
        <p className="mt-3 text-stone-700">{post.log?.note ?? post.caption}</p>
      )}

      <footer className="mt-3 flex gap-4 text-sm text-stone-600">
        <button
          type="button"
          aria-pressed={post.i_kudoed}
          aria-label={`Kudos (${post.kudos_count})`}
          onClick={() => kudos.mutate({ postId: post.id, on: !post.i_kudoed })}
          className={cn('flex items-center gap-1', post.i_kudoed && 'text-brand-600')}
        >
          <Heart className={cn('size-5', post.i_kudoed && 'fill-brand-600')} aria-hidden />
          {post.kudos_count}
        </button>
        <button
          type="button"
          aria-label={`Comments (${post.comment_count})`}
          onClick={() => onComments(post.id)}
          className="flex items-center gap-1"
        >
          <MessageCircle className="size-5" aria-hidden />
          {post.comment_count}
        </button>
      </footer>
    </article>
  )
}
