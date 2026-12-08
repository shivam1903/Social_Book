import { StarRating } from '@/features/books/StarRating'
import { Heart, MessageCircle, Pencil } from 'lucide-react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/features/auth/AuthProvider'
import { BookCover } from '@/features/books/BookCover'
import { cn } from '@/lib/utils'
import type { FeedPost } from '@/types/app'
import { dayLabel, localDateString } from '@/features/logs/heatmapData'
import { timeAgo, useQuoteImage, useToggleKudos } from './api'
import { copy } from '@/copy'

/** A session logged for an earlier day than it was posted. */
function backdated(logDate: string, createdAt: string): boolean {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return logDate < localDateString(new Date(createdAt), tz)
}

/** A post always gets the same line, picked from its id. */
function pick<T>(lines: readonly T[], id: string): T {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return lines[Math.abs(h) % lines.length]
}

function headline(p: FeedPost): string {
  const f = copy.feed
  switch (p.kind) {
    case 'log':
      return p.log?.pages
        ? pick(f.pages, p.id)(p.log.pages)
        : p.log?.minutes
          ? pick(f.minutes, p.id)(p.log.minutes)
          : pick(f.session, p.id)
    case 'finished':
      return pick(f.finished, p.id)
    case 'quote':
      return pick(f.quote, p.id)
    case 'recommended':
      return pick(f.recommended, p.id)
  }
}

function QuoteImage({ path }: { path: string }) {
  const { data: url } = useQuoteImage(path)
  return url ? (
    <img
      src={url}
      alt="Quote photo"
      loading="lazy"
      className="mx-auto mt-3 max-h-[32rem] w-[96%] -rotate-1 rounded-lg border-4 border-paper-cream bg-paper-cream object-contain shadow-md"
    />
  ) : (
    <div className="mt-3 aspect-[4/3] w-full animate-pulse rounded-xl bg-stone-200" />
  )
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-stone-500">{label}</span>
      <span className="font-book text-2xl font-semibold tabular-nums leading-tight">{value}</span>
    </div>
  )
}

export function PostCard({ post, onComments }: { post: FeedPost; onComments: (id: string) => void }) {
  const kudos = useToggleKudos()
  const { session } = useAuth()
  const mine = post.author.id === session?.user.id
  const name = post.author.display_name ?? post.author.username
  const note = post.kind !== 'quote' ? (post.log?.note ?? post.caption) : null
  return (
    <article className="rounded-2xl border border-stone-200 bg-surface p-4" data-testid="post">
      <header className="flex items-center gap-3">
        <Link to={`/u/${post.author.username}`}>
          <Avatar name={name} url={post.author.avatar_url} />
        </Link>
        <div className="min-w-0 flex-1 text-sm">
          <p>
            <Link to={`/u/${post.author.username}`} className="font-semibold">
              {name}
            </Link>{' '}
            <span className="text-stone-600">
              {post.book
                ? headline(post)
                : headline(post).replace(
                    / (of|inside|in|on|into|with|from|about|up|finished|around|hands:|shelf:)$/,
                    '',
                  )}
            </span>
            {post.book && <span className="font-book font-semibold"> {post.book.title}</span>}
          </p>
          <p className="text-xs text-stone-500">
            {timeAgo(post.created_at)}
            {post.kind === 'log' && post.log && backdated(post.log.log_date, post.created_at)
              ? `, read on ${dayLabel(post.log.log_date)}`
              : ''}
          </p>
        </div>
      </header>

      {post.kind === 'log' && post.log && (post.log.pages || post.log.minutes) && (
        <div className="mt-3 flex gap-8">
          {post.log.pages ? <Stat label="Pages" value={post.log.pages} /> : null}
          {post.log.minutes ? <Stat label="Time" value={`${post.log.minutes} min`} /> : null}
        </div>
      )}

      {post.quote?.image_path && <QuoteImage path={post.quote.image_path} />}
      {post.quote?.text && (
        <blockquote className="mx-1 mt-3 -rotate-1 rounded-lg bg-paper-cream px-4 py-3 shadow-md">
          <p className="font-book text-lg font-semibold leading-snug text-ink">
            <span className="box-decoration-clone bg-[linear-gradient(transparent_55%,var(--color-marker)_55%)] [-webkit-box-decoration-break:clone]">
              {post.quote.text}
            </span>
          </p>
          {post.quote.page && <p className="mt-1.5 text-right text-xs text-ink/60">p. {post.quote.page}</p>}
        </blockquote>
      )}
      {post.kind === 'finished' && post.rating ? (
        <div className="mt-2">
          <StarRating size="sm" value={post.rating} />
        </div>
      ) : null}
      {note && <p className="mt-3 leading-relaxed text-stone-700">{note}</p>}

      {post.book && (
        <Link
          to={`/book/${post.book.id}`}
          className="mt-3 flex items-center gap-3 rounded-xl bg-stone-50 p-2 transition-colors hover:bg-stone-100"
        >
          <BookCover book={post.book} className="w-11 shrink-0" />
          <span className="min-w-0">
            <span className="font-book line-clamp-2 font-semibold leading-snug">{post.book.title}</span>
            <span className="block truncate text-sm text-stone-500">{post.book.authors.join(', ')}</span>
          </span>
        </Link>
      )}

      <footer className="-mb-1 mt-2 flex gap-1 text-sm text-stone-600">
        <button
          type="button"
          aria-pressed={post.i_kudoed}
          aria-label={`${copy.feed.cheers} (${post.kudos_count})`}
          onClick={() => kudos.mutate({ postId: post.id, on: !post.i_kudoed })}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2 py-1.5 hover:bg-stone-100',
            post.i_kudoed && 'text-coral-text',
          )}
        >
          <Heart className={cn('size-5', post.i_kudoed && 'fill-coral text-coral')} aria-hidden />
          {post.kudos_count}
        </button>
        <button
          type="button"
          aria-label={`Comments (${post.comment_count})`}
          onClick={() => onComments(post.id)}
          className="flex items-center gap-1.5 rounded-full px-2 py-1.5 hover:bg-stone-100"
        >
          <MessageCircle className="size-5" aria-hidden />
          {post.comment_count}
        </button>
        {mine && post.kind === 'log' && post.log?.id && (
          <Link
            to={`/profile/logs?edit=${post.log.id}`}
            className="ml-auto flex items-center gap-1.5 rounded-full px-2 py-1.5 hover:bg-stone-100"
          >
            <Pencil className="size-4" aria-hidden /> Edit
          </Link>
        )}
      </footer>
    </article>
  )
}
