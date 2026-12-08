import { Link } from 'react-router'
import { Confetti } from '@/components/Confetti'
import { Highlight } from '@/components/ui/highlight'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { BookCover } from '@/features/books/BookCover'
import { useProfileStats } from '@/features/friends/api'
import type { Book } from '@/types/app'

/** "That's a wrap!": confetti, the book tilted big, and how the year's goal is going. */
export function FinishedCelebration({
  book,
  onClose,
}: {
  book: Pick<Book, 'id' | 'title' | 'cover_url'>
  onClose: () => void
}) {
  const { profile, session } = useAuth()
  const { data: stats } = useProfileStats(session?.user.id)
  const year = new Date().getFullYear()
  const goal = profile?.goal_year === year ? profile.yearly_goal : null
  const done = stats?.books_this_year ?? 0
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wrap-title"
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-paper px-6 text-center"
    >
      <Confetti />
      <div className="relative">
        <BookCover book={book} className="w-40 shadow-xl" />
        {goal && done > 0 && (
          <span className="absolute -right-6 -top-3 rotate-6 rounded-full bg-lime px-3 py-1 text-sm font-extrabold text-ink shadow-sm">
            {copy.finished.sticker(done, goal)}
          </span>
        )}
      </div>
      <h1 id="wrap-title" className="text-[2rem] leading-tight font-extrabold">
        {copy.finished.titlePre} <Highlight>{book.title}</Highlight>!
      </h1>
      <p className="max-w-xs text-sm text-stone-600">
        {goal
          ? done >= goal
            ? copy.finished.goalReached(goal)
            : copy.finished.goalLeft(done, goal)
          : copy.finished.noGoal}
      </p>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Link
          to={`/book/${book.id}`}
          className="rounded-full bg-brand-600 py-3 font-bold text-on-primary"
          onClick={onClose}
        >
          {copy.finished.review}
        </Link>
        <button type="button" onClick={onClose} className="rounded-full py-3 font-semibold text-brand-700">
          {copy.finished.close}
        </button>
      </div>
    </div>
  )
}
