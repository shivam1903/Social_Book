import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSetShelf, useShelf } from '@/features/books/api'
import { BookSearch } from '@/features/books/BookSearch'
import { useRecentLogs } from '@/features/logs/api'

/**
 * Nudges a new reader to their first log, the step almost nobody reached. With a book on
 * Reading it links straight to logging it; without one it asks what they're reading now,
 * shelves it as Reading and opens the Log screen on it.
 */
export function FirstLogCard() {
  const { profile } = useAuth()
  const { data: shelf = [], isPending } = useShelf()
  const { data: logs = [] } = useRecentLogs()
  const setShelf = useSetShelf()
  const navigate = useNavigate()
  const [hidden, setHidden] = useState(false)
  const [picking, setPicking] = useState(false)

  if (!profile?.onboarded || profile.first_log_at || logs.length > 0 || hidden || isPending) return null
  const reading = shelf.find((s) => s.status === 'reading')

  async function startReading(bookId: string) {
    await setShelf.mutateAsync({ bookId, status: 'reading' })
    navigate(`/log?book=${bookId}`)
  }

  return (
    <section
      aria-label={reading ? copy.welcome.firstLogTitle : copy.welcome.pickTitle}
      data-testid="first-log-card"
      className="rounded-[var(--radius-card)] border-2 border-brand-200 bg-brand-50 p-4"
    >
      <h2 className="font-book text-lg font-extrabold">
        {reading ? copy.welcome.firstLogTitle : copy.welcome.pickTitle}
      </h2>
      <p className="mt-0.5 text-sm text-stone-600">
        {reading ? copy.welcome.firstLogSub(reading.book.title) : copy.welcome.pickSub}
      </p>
      {picking && !reading ? (
        <div className="mt-3">
          <BookSearch
            autoFocus
            renderAction={(b) => (
              <Button
                size="sm"
                onClick={() => void startReading(b.id)}
                disabled={setShelf.isPending}
                aria-label={`Reading ${b.title}`}
              >
                {copy.welcome.pickThis}
              </Button>
            )}
          />
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          {reading ? (
            <Link
              to={`/log?book=${reading.book_id}`}
              className="flex-1 rounded-full bg-brand-600 px-4 py-2.5 text-center font-bold text-on-primary"
            >
              {copy.welcome.firstLogCta}
            </Link>
          ) : (
            <Button className="flex-1" onClick={() => setPicking(true)}>
              {copy.welcome.pickCta}
            </Button>
          )}
          <button type="button" className="text-sm font-semibold text-stone-600" onClick={() => setHidden(true)}>
            {copy.welcome.later}
          </button>
        </div>
      )}
    </section>
  )
}
