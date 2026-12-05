import { BookOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Book } from '@/types/app'

export function BookCover({
  book,
  className,
}: {
  book: Pick<Book, 'title' | 'cover_url'>
  className?: string
}) {
  if (!book.cover_url) {
    return (
      <div
        className={cn(
          'flex aspect-[2/3] items-center justify-center rounded-md bg-stone-200 p-1 text-center text-[10px] text-stone-500',
          className,
        )}
      >
        <BookOpen className="size-5" aria-hidden />
      </div>
    )
  }
  return (
    <img
      src={book.cover_url}
      alt={`Cover of ${book.title}`}
      loading="lazy"
      className={cn('aspect-[2/3] rounded-md bg-stone-200 object-cover shadow-sm', className)}
    />
  )
}
