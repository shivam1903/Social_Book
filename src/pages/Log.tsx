import { Camera, Flame } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { StarRating } from '@/features/books/StarRating'
import { useFinishBook, useLogReading, useMyStreak, useRecentLogs } from '@/features/logs/api'
import { cn } from '@/lib/utils'

export function Log() {
  const { data: shelf = [], isPending } = useShelf()
  const { data: logs = [] } = useRecentLogs()
  const { data: streak } = useMyStreak()
  const logReading = useLogReading()
  const finish = useFinishBook()

  const reading = shelf.filter((s) => s.status === 'reading')
  const lastLogged = logs.find((l) => reading.some((r) => r.book_id === l.book_id))?.book_id
  const [bookId, setBookId] = useState<string | null>(null)
  const [unit, setUnit] = useState<'pages' | 'minutes'>('pages')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [finishing, setFinishing] = useState(false)
  const [rating, setRating] = useState<number | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const selected = bookId ?? lastLogged ?? reading[0]?.book_id ?? null
  const book = reading.find((r) => r.book_id === selected)

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(null), 4000)
    return () => clearTimeout(t)
  }, [saved])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    const n = Number(amount)
    if (!Number.isFinite(n) || n <= 0) return
    const res = await logReading.mutateAsync({
      bookId: selected,
      pages: unit === 'pages' ? n : null,
      minutes: unit === 'minutes' ? n : null,
      note,
    })
    setAmount('')
    setNote('')
    setSaved(`Logged! ${res.current_streak}-day streak.`)
  }

  async function markFinished() {
    if (!selected) return
    await finish.mutateAsync({ bookId: selected, rating })
    setFinishing(false)
    setRating(null)
    setBookId(null)
    setSaved('Finished! Added to your Read shelf.')
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Log reading</h1>
        <p className="flex items-center gap-1 font-semibold text-brand-600" aria-label="Current streak">
          <Flame className="size-5" aria-hidden /> {streak?.current_streak ?? 0}
        </p>
      </div>

      {saved && (
        <p role="status" className="rounded-xl bg-green-50 p-3 text-green-900">
          {saved}
        </p>
      )}

      {isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : reading.length === 0 ? (
        <p className="rounded-2xl bg-white p-4 text-stone-600 shadow-sm">
          Nothing on your Reading shelf yet.{' '}
          <Link to="/search" className="font-medium text-brand-600">
            Find a book
          </Link>{' '}
          and mark it Reading.
        </p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Book">
            {reading.map((r) => (
              <button
                key={r.book_id}
                type="button"
                role="radio"
                aria-checked={r.book_id === selected}
                aria-label={r.book.title}
                onClick={() => setBookId(r.book_id)}
                className={cn(
                  'w-20 shrink-0 rounded-lg p-1',
                  r.book_id === selected ? 'ring-2 ring-brand-600' : 'opacity-60',
                )}
              >
                <BookCover book={r.book} className="w-full" />
              </button>
            ))}
          </div>
          {book && <p className="-mt-2 font-medium">{book.book.title}</p>}

          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={unit === 'pages' ? 'Pages read' : 'Minutes read'}
                placeholder={unit === 'pages' ? 'Pages' : 'Minutes'}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="flex-1 text-lg"
                autoFocus
              />
              <div className="flex rounded-full bg-stone-100 p-1 text-sm" role="group" aria-label="Unit">
                {(['pages', 'minutes'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => setUnit(u)}
                    className={cn('rounded-full px-3', unit === u && 'bg-white font-semibold shadow-sm')}
                  >
                    {u === 'pages' ? 'Pages' : 'Min'}
                  </button>
                ))}
              </div>
            </div>
            <Input
              aria-label="Note"
              placeholder="Add a note (optional)"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button type="submit" size="lg" disabled={!amount || logReading.isPending}>
              {logReading.isPending ? 'Saving…' : 'Save log'}
            </Button>
            {logReading.error && <p className="text-sm text-red-700">{logReading.error.message}</p>}
          </form>

          <div className="grid grid-cols-2 gap-2">
            <Link
              to={`/quote/new?book=${selected}`}
              className="flex items-center justify-center gap-2 rounded-full border border-stone-300 py-2 font-medium"
            >
              <Camera className="size-5" aria-hidden /> Add quote
            </Link>
            <Button variant="outline" onClick={() => setFinishing((f) => !f)}>
              Finished it
            </Button>
          </div>

          {finishing && (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <p className="font-medium">How was it?</p>
              <StarRating value={rating} onChange={setRating} />
              <Button onClick={markFinished} disabled={finish.isPending}>
                Mark as read
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
