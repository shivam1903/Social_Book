import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BookCover } from '@/features/books/BookCover'
import { useAuth } from '@/features/auth/AuthProvider'
import { useFeed } from '@/features/feed/api'
import { usePopularHere } from '@/features/feed/discoverApi'
import { bookmarkPercent, editionPages } from '@/features/logs/bookmark'
import { copy } from '@/copy'
import type { ShelfItem } from '@/types/app'

const card = 'rounded-[var(--radius-card)] border border-stone-200 bg-surface p-4'

/** The books on your nightstand, with how far through each one your bookmark is. */
export function NowReading({ shelf, className }: { shelf: ShelfItem[]; className?: string }) {
  const reading = shelf.filter((s) => s.status === 'reading').slice(0, 2)
  if (reading.length === 0) return null
  return (
    <section className={className ?? card} aria-label="On your nightstand">
      <h2 className="font-extrabold">On your nightstand</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {reading.map((s) => {
          const pct = bookmarkPercent(s.current_page, editionPages(s))
          return (
            <li key={s.book_id} className="flex items-center gap-2">
              <Link to={`/book/${s.book_id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <BookCover book={s.book} className="w-11 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="font-book block truncate text-sm font-bold">{s.book.title}</span>
                  <span className="block truncate text-xs text-stone-500">{s.book.authors[0]}</span>
                  {pct !== null && (
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                        <span
                          className="block h-full rounded-full bg-brand-600"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                      <span className="text-xs font-semibold text-stone-600">{pct}%</span>
                    </span>
                  )}
                </span>
              </Link>
              <Link
                to={`/log?book=${s.book_id}`}
                aria-label={`Log ${s.book.title}`}
                className="shrink-0 rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-on-primary"
              >
                {copy.bookmark.log}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** One line from the feed, the same all day. */
export function QuoteOfTheDay() {
  const { data } = useFeed()
  const quotes = (data?.pages[0] ?? []).filter((p) => p.kind === 'quote' && p.quote?.text && p.book)
  if (quotes.length === 0) return null
  const day = Math.floor(Date.now() / 86_400_000)
  const q = quotes[day % quotes.length]
  return (
    <section className={card} aria-label="Line of the day">
      <h2 className="font-extrabold">Line of the day</h2>
      <blockquote className="mt-3 -rotate-1 rounded-lg bg-paper-cream px-3 py-2.5 shadow-sm">
        <p className="font-book line-clamp-4 font-semibold leading-snug text-ink">{q.quote!.text}</p>
      </blockquote>
      <p className="mt-2 truncate text-xs text-stone-500">
        <Link to={`/book/${q.book!.id}`} className="font-semibold text-stone-700 hover:underline">
          {q.book!.title}
        </Link>
        , saved by {q.author.display_name ?? q.author.username}
      </p>
    </section>
  )
}

/** Who has opened a book this week. */
export function FriendsReading() {
  const { session } = useAuth()
  const { data } = useFeed()
  const weekAgo = Date.now() - 7 * 86_400_000
  const seen = new Set<string>()
  const rows = (data?.pages[0] ?? []).filter((p) => {
    if (p.kind !== 'log' || !p.book || p.author.id === session?.user.id) return false
    if (new Date(p.created_at).getTime() < weekAgo || seen.has(p.author.id)) return false
    seen.add(p.author.id)
    return true
  })
  if (rows.length === 0) return null
  return (
    <section className={card} aria-label="Reading this week">
      <h2 className="font-extrabold">Reading this week</h2>
      <ul className="mt-3 flex flex-col gap-2.5">
        {rows.slice(0, 4).map((p) => (
          <li key={p.id} className="flex items-center gap-2.5">
            <Avatar
              name={p.author.display_name ?? p.author.username}
              url={p.author.avatar_url}
              className="size-8"
            />
            <span className="min-w-0 text-sm">
              <span className="font-semibold">{p.author.display_name ?? p.author.username}</span>{' '}
              <span className="text-stone-500">
                {bookmarkPercent(p.log?.end_page, p.book?.page_count) !== null
                  ? `is ${bookmarkPercent(p.log?.end_page, p.book?.page_count)}% into`
                  : 'is in'}
              </span>{' '}
              <Link to={`/book/${p.book!.id}`} className="font-book font-bold hover:underline">
                {p.book!.title}
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The books Social Book readers shelved most this month. */
export function PopularHere() {
  const { data = [] } = usePopularHere()
  if (data.length === 0) return null
  return (
    <section className={card} aria-label="Popular on Social Book">
      <h2 className="font-extrabold">Popular on Social Book</h2>
      <ol className="mt-3 flex flex-col gap-2.5">
        {data.slice(0, 5).map((b, i) => (
          <li key={b.id}>
            <Link to={`/book/${b.id}`} className="flex items-center gap-3">
              <span className="font-book w-4 shrink-0 text-center font-extrabold text-stone-400">
                {i + 1}
              </span>
              <BookCover book={b} tilt={false} className="w-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="font-book block truncate text-sm font-bold">{b.title}</span>
                <span className="block truncate text-xs text-stone-500">
                  {b.readers} {b.readers === 1 ? 'reader' : 'readers'}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
