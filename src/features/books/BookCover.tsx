import { BookOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Book } from '@/types/app'

/** The spec's repeating tilt set, in degrees. A book always gets the same one. */
const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5]

function tiltFor(title: string): number {
  let h = 0
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) | 0
  return TILTS[Math.abs(h) % TILTS.length]
}

/**
 * A book cover at 2:3 with a spine shadow on the left edge, slightly tilted like a book
 * set down on a table. Pass tilt={false} for thumbnails under 40 px or where it must sit
 * straight. Without a cover image it shows a coloured card with the title.
 */
export function BookCover({
  book,
  className,
  tilt = true,
}: {
  book: Pick<Book, 'title' | 'cover_url'>
  className?: string
  tilt?: boolean
}) {
  const style = tilt ? { rotate: `${tiltFor(book.title)}deg` } : undefined
  return (
    <span
      className={cn(
        'relative block aspect-[2/3] overflow-hidden rounded-md bg-stone-200 shadow-sm',
        className,
      )}
      style={style}
    >
      {book.cover_url ? (
        <img
          src={book.cover_url}
          alt={`Cover of ${book.title}`}
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-brand-50 p-1.5 text-center text-brand-700">
          <BookOpen className="size-4 shrink-0" aria-hidden />
          <span className="font-book line-clamp-4 text-[10px] font-semibold leading-tight">{book.title}</span>
        </span>
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/25 to-transparent"
      />
    </span>
  )
}
