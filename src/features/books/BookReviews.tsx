import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { ShelfStatus } from '@/types/app'
import { StarRating } from './StarRating'

type Review = {
  user_id: string
  author: { username: string; display_name: string | null; avatar_url: string | null }
  rating: number | null
  review: string
  status: ShelfStatus
  updated_at: string
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Reviews readers chose to share, newest first. Nothing when there are none. */
export function BookReviews({ bookId }: { bookId: string }) {
  const { session } = useAuth()
  const { data = [] } = useQuery({
    queryKey: ['book-reviews', bookId],
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('book_reviews', { p_book: bookId })
      if (error) throw error
      return data as Review[]
    },
  })
  if (data.length === 0) return null
  return (
    <section className="flex flex-col gap-3" aria-label="Reviews" data-testid="book-reviews">
      <h2 className="text-lg font-extrabold">{copy.book.reviewsTitle(data.length)}</h2>
      <ul className="flex flex-col gap-3">
        {data.map((r) => (
          <ReviewItem key={r.user_id} review={r} mine={r.user_id === session?.user.id} />
        ))}
      </ul>
    </section>
  )
}

function ReviewItem({ review: r, mine }: { review: Review; mine: boolean }) {
  const [open, setOpen] = useState(false)
  const name = r.author.display_name ?? r.author.username
  const long = r.review.length > 280
  return (
    <li className="rounded-[var(--radius-card)] border border-stone-200 bg-surface p-3">
      <div className="flex items-center gap-2.5">
        <Link to={mine ? '/profile' : `/u/${r.author.username}`}>
          <Avatar name={name} url={r.author.avatar_url} className="size-8" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{mine ? 'You' : name}</p>
          <p className="text-xs text-stone-500">
            {DAY.format(new Date(r.updated_at))}
            {r.status === 'dnf' ? ', did not finish' : r.status === 'reading' ? ', still reading' : ''}
          </p>
        </div>
        {r.rating ? <StarRating size="sm" value={r.rating} /> : null}
      </div>
      <p
        className={`mt-2 whitespace-pre-line text-sm leading-relaxed text-stone-700 ${long && !open ? 'line-clamp-4' : ''}`}
      >
        {r.review}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="mt-1 text-sm font-semibold text-brand-700"
        >
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </li>
  )
}
