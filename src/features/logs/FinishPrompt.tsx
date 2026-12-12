import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { StarRating } from '@/features/books/StarRating'
import type { Book } from '@/types/app'
import { useFinishBook } from './api'
import { FinishedCelebration } from './FinishedCelebration'

/**
 * "The final page! How was it?": a rating and Mark as read, then the confetti. Used wherever a
 * log can reach the last page (Log screen, quote screen, editing a log).
 */
export function FinishPrompt({
  book,
  onDone,
  onFinished,
  className,
}: {
  book: Pick<Book, 'id' | 'title' | 'cover_url'>
  /** Called after the celebration closes (finished) or on "Not yet" (finished = false). */
  onDone: (finished: boolean) => void
  /** Show the celebration yourself (when this prompt may unmount once the book leaves Reading). */
  onFinished?: () => void
  className?: string
}) {
  const finish = useFinishBook()
  const [rating, setRating] = useState<number | null>(null)
  const [wrapped, setWrapped] = useState(false)

  if (wrapped) return <FinishedCelebration book={book} onClose={() => onDone(true)} />
  return (
    <div
      data-testid="finish-prompt"
      className={
        className ?? 'flex flex-col items-center gap-3 rounded-2xl border border-stone-200 bg-surface p-4'
      }
    >
      <p className="font-medium">{copy.hints.finished}</p>
      <StarRating value={rating} onChange={setRating} />
      <div className="flex gap-2">
        <Button
          onClick={async () => {
            await finish.mutateAsync({ bookId: book.id, rating })
            if (onFinished) onFinished()
            else setWrapped(true)
          }}
          disabled={finish.isPending}
        >
          Mark as read
        </Button>
        <Button variant="ghost" onClick={() => onDone(false)}>
          Not yet
        </Button>
      </div>
      {finish.error && <p className="text-sm text-red-700">{finish.error.message}</p>}
    </div>
  )
}
