import { Flame, BookPlus, Camera, Check, ChevronRight, Link2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { useAuth } from '@/features/auth/AuthProvider'
import { dayLabel, localDateString, shiftDate } from '@/features/logs/heatmapData'
import { useLogReading, useMyStreak, useRecentLogs } from '@/features/logs/api'
import { bookmarkPercent, editionPages, previewBookmark } from '@/features/logs/bookmark'
import { EditPages } from '@/features/logs/EditPages'
import { FinishEta } from '@/features/logs/FinishEta'
import { cn } from '@/lib/utils'
import { copy } from '@/copy'
import { StreakSticker } from '@/components/ui/stickers'
import { FinishPrompt } from '@/features/logs/FinishPrompt'
import { FinishedCelebration } from '@/features/logs/FinishedCelebration'
import { BookmarkFixer } from '@/features/logs/BookmarkFixer'
import type { QuoteNewState } from '@/pages/QuoteNew'
import type { ShelfItem } from '@/types/app'

export function Log() {
  const { data: shelf = [], isPending } = useShelf()
  const { data: logs = [] } = useRecentLogs()
  const { data: streak } = useMyStreak()
  const logReading = useLogReading()

  const reading = shelf.filter((s) => s.status === 'reading')
  const lastLogged = logs.find((l) => reading.some((r) => r.book_id === l.book_id))?.book_id
  // /log?book=<id> (the Log buttons on the book page, shelves and nightstand) picks that book.
  const [params] = useSearchParams()
  const [bookId, setBookId] = useState<string | null>(params.get('book'))
  const [unit, setUnit] = useState<'page' | 'minutes'>('page')
  const [amount, setAmount] = useState('')
  const [startPage, setStartPage] = useState('')
  const [note, setNote] = useState('')
  // A snapshot, so the prompt and its confetti stay up after the book leaves the Reading shelf.
  const [finishing, setFinishing] = useState<ShelfItem['book'] | null>(null)
  const [wrapped, setWrapped] = useState<ShelfItem['book'] | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const { profile } = useAuth()
  const today = localDateString(
    new Date(),
    profile?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const yesterday = shiftDate(today, -1)
  const [logDate, setLogDate] = useState<string | null>(null) // null = today
  const day = logDate ?? today
  const [picking, setPicking] = useState(false)

  const picked = bookId && reading.some((r) => r.book_id === bookId) ? bookId : null
  const selected = picked ?? lastLogged ?? reading[0]?.book_id ?? null
  const book = reading.find((r) => r.book_id === selected)

  // A bookmark of 0 is no bookmark: the "already read up to" field still shows.
  const bookmark = book?.current_page && book.current_page > 0 ? book.current_page : null
  const pageCount = editionPages(book)
  const percent = bookmarkPercent(bookmark, pageCount)
  // An earlier day with later logs of this book fits between them: the database works it out.
  const laterLogged = logs.some((l) => l.book_id === selected && l.log_date > day)
  const typed = amount.trim() === '' ? null : Number(amount)
  const preview =
    unit === 'page' && !laterLogged
      ? previewBookmark({
          page: typed,
          bookmark,
          startPage: startPage.trim() ? Number(startPage) : null,
          pageCount,
        })
      : null

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(null), 4000)
    return () => clearTimeout(t)
  }, [saved])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    const n = Math.round(Number(amount))
    if (!Number.isFinite(n) || n <= 0) return
    const res = await logReading.mutateAsync({
      bookId: selected,
      endPage: unit === 'page' ? n : null,
      startPage: unit === 'page' && bookmark === null && startPage.trim() ? Number(startPage) : null,
      minutes: unit === 'minutes' ? n : null,
      note,
      logDate: day === today ? null : day,
    })
    setAmount('')
    setStartPage('')
    setNote('')
    const when = day === today ? '' : ` for ${dayLabel(day)}`
    const reachedEnd = !res.bookmark_moved && Boolean(res.page_count) && res.end_page >= res.page_count!
    setSaved(
      res.bookmark_moved
        ? copy.log.movedBack(res.end_page)
        : `${res.pages > 0 ? copy.log.loggedPages(res.pages, res.end_page) : 'Logged'}${when}. ${res.current_streak}-day streak.${reachedEnd ? ` ${copy.log.lastPage}` : ''}`,
    )
    if (reachedEnd && book) setFinishing(book.book)
    setLogDate(null)
    setPicking(false)
  }

  function finishDone(finished: boolean) {
    setFinishing(null)
    if (!finished) return
    setBookId(null)
    setSaved('Finished! Added to your Read shelf.')
  }

  return (
    <section className="flex flex-col gap-5">
      {wrapped && <FinishedCelebration book={wrapped} onClose={() => setWrapped(null)} />}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] leading-tight font-extrabold">{copy.log.title}</h1>
          <p className="text-sm text-stone-600">{copy.hints.log}</p>
        </div>
        <p aria-label="Current streak" className="mt-1">
          <StreakSticker days={streak?.current_streak ?? 0} />
        </p>
      </div>

      {saved && (
        <p role="status" className="rounded-xl bg-green-50 p-3 text-green-900">
          {saved}
        </p>
      )}

      {isPending ? (
        <p className="text-stone-500">{copy.loading.log}</p>
      ) : reading.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-surface p-4 text-stone-600">
          <p className="font-medium text-stone-800">{copy.empty.nightstand}</p>
          <p className="mt-1 text-sm">
            <Link to="/search" className="font-medium text-brand-600">
              Find a book
            </Link>{' '}
            and mark it Reading, then come back and tell us how far you got.
          </p>
        </div>
      ) : (
        <>
          <div
            className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 pt-2"
            role="radiogroup"
            aria-label="Book"
          >
            {reading.map((r) => {
              const on = r.book_id === selected
              return (
                <button
                  key={r.book_id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={r.book.title}
                  onClick={() => (setBookId(r.book_id), setFinishing(null))}
                  className="flex w-24 shrink-0 flex-col gap-1.5 text-left"
                >
                  <span className="relative block">
                    <BookCover
                      tilt={false}
                      book={r.book}
                      className={cn(
                        'w-full transition-opacity',
                        on ? 'ring-2 ring-brand-600 ring-offset-2 ring-offset-paper' : 'opacity-55',
                      )}
                    />
                    {on && (
                      <span className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-brand-600 text-on-primary">
                        <Check className="size-4" aria-hidden />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'font-book line-clamp-2 text-xs leading-tight',
                      on ? 'font-semibold' : 'text-stone-500',
                    )}
                  >
                    {r.book.title}
                  </span>
                </button>
              )
            })}
          </div>

          <form onSubmit={submit} className="flex flex-col gap-3">
            {unit === 'page' && (
              <div data-testid="bookmark" className="flex flex-col gap-1.5">
                <p className="text-sm text-stone-600">
                  {bookmark === null ? (
                    copy.log.noBookmark
                  ) : (
                    <>
                      Bookmark on <span className="font-semibold text-stone-900">page {bookmark}</span>
                      {pageCount ? ` of ${pageCount}` : ''}
                      {percent !== null && ` (${percent}%)`}
                    </>
                  )}
                </p>
                {percent !== null && (
                  <span className="h-1.5 overflow-hidden rounded-full bg-stone-100" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-brand-600"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                )}
                {selected && <FinishEta bookId={selected} bookmark={bookmark} pageCount={pageCount} />}
                {selected && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {bookmark !== null && (
                      <BookmarkFixer key={`f${selected}`} bookId={selected} bookmark={bookmark} />
                    )}
                    <EditPages
                      key={`p${selected}`}
                      bookId={selected}
                      override={book?.page_count_override}
                      catalogue={book?.book.page_count}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={unit === 'page' ? 'Page number' : 'Minutes read'}
                placeholder={
                  unit === 'page'
                    ? bookmark !== null
                      ? copy.bookmark.pastPage(bookmark)
                      : copy.log.pagePlaceholder
                    : 'Minutes'
                }
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="flex-1 text-lg"
                autoFocus
              />
              <div className="flex rounded-full bg-stone-100 p-1 text-sm" role="group" aria-label="Unit">
                {(['page', 'minutes'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => (setUnit(u), setAmount(''))}
                    className={cn('rounded-full px-3', unit === u && 'bg-surface font-semibold shadow-sm')}
                  >
                    {u === 'page' ? 'Page' : 'Min'}
                  </button>
                ))}
              </div>
            </div>
            {unit === 'page' && bookmark === null && (
              <label className="flex items-center gap-2 text-sm text-stone-600">
                <span className="flex-1">{copy.log.startedFrom}</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label="Already read up to page"
                  placeholder="0"
                  value={startPage}
                  onChange={(e) => setStartPage(e.target.value)}
                  className="w-24"
                />
              </label>
            )}
            {unit === 'minutes' && (
              <div className="flex gap-2" aria-label="Quick amounts">
                {[15, 30, 60].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setAmount(String(n))}
                    className={cn(
                      'rounded-full border px-3 py-1 text-sm tabular-nums',
                      amount === String(n)
                        ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700'
                        : 'border-stone-300 bg-surface text-stone-600',
                    )}
                  >
                    {n} min
                  </button>
                ))}
              </div>
            )}
            {preview && preview.kind !== 'empty' && (
              <p
                role="note"
                data-testid="bookmark-preview"
                className={cn(
                  'text-sm',
                  preview.kind === 'forward' && !preview.pastEnd ? 'text-brand-700' : 'text-stone-600',
                )}
              >
                {preview.kind === 'forward'
                  ? preview.pastEnd
                    ? copy.log.pastEnd(preview.pages, pageCount ?? 0)
                    : preview.reachesEnd
                      ? copy.log.reachesEnd(preview.pages)
                      : copy.log.pagesToday(preview.pages, day === today)
                  : preview.kind === 'behind'
                    ? copy.log.behind(preview.bookmark)
                    : copy.log.same(preview.bookmark)}
              </p>
            )}
            {unit === 'page' && laterLogged && amount && (
              <p role="note" className="text-sm text-stone-600">
                {copy.log.between}
              </p>
            )}
            <Input
              aria-label="Note"
              placeholder={copy.hints.logNote}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Day">
              {[
                {
                  label: 'Today',
                  on: day === today && !picking,
                  pick: () => (setLogDate(null), setPicking(false)),
                },
                {
                  label: 'Yesterday',
                  on: day === yesterday && !picking,
                  pick: () => (setLogDate(yesterday), setPicking(false)),
                },
                { label: 'Earlier', on: picking, pick: () => setPicking(true) },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={o.on}
                  onClick={o.pick}
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm',
                    o.on
                      ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700'
                      : 'border-stone-300 bg-surface text-stone-600',
                  )}
                >
                  {o.label}
                </button>
              ))}
              {picking && (
                <input
                  type="date"
                  aria-label="Date read"
                  value={day}
                  min={shiftDate(today, -30)}
                  max={today}
                  onChange={(e) => e.target.value && setLogDate(e.target.value)}
                  className="h-9 rounded-xl border border-stone-300 bg-surface px-2 text-sm outline-none focus:border-brand-500"
                />
              )}
            </div>
            {day === today && !logs.some((l) => l.log_date === today) && (
              <div
                className="flex items-center gap-3 rounded-2xl bg-coral/15 p-3"
                data-testid="streak-preview"
              >
                <span className="flex size-10 shrink-0 -rotate-6 items-center justify-center rounded-xl bg-coral text-ink">
                  <Flame className="size-5 fill-ink/15" aria-hidden />
                </span>
                <p className="text-sm text-stone-700">
                  <span className="font-bold text-stone-900">
                    {copy.log.preview((streak?.current_streak ?? 0) + 1)}
                  </span>{' '}
                  {copy.log.record(streak?.best_streak ?? 0)}
                </p>
              </div>
            )}
            <Button
              type="submit"
              size="lg"
              disabled={!amount || preview?.kind === 'same' || logReading.isPending}
            >
              {logReading.isPending
                ? copy.saving.log
                : day === today
                  ? copy.log.save
                  : copy.log.saveFor(dayLabel(day))}
            </Button>
            {logReading.error && <p className="text-sm text-red-700">{logReading.error.message}</p>}
          </form>

          <Link
            to={`/quote/new?book=${selected}`}
            // Carry the page or minutes typed here but not yet saved, so the quote screen can save them too.
            state={
              Number(amount) > 0 && preview?.kind !== 'same'
                ? ({
                    pendingLog: {
                      endPage: unit === 'page' ? Math.round(Number(amount)) : null,
                      startPage:
                        unit === 'page' && bookmark === null && startPage.trim() ? Number(startPage) : null,
                      minutes: unit === 'minutes' ? Number(amount) : null,
                      note,
                      logDate: day === today ? null : day,
                    },
                  } satisfies QuoteNewState)
                : undefined
            }
            className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-surface p-3"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Camera className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{copy.log.quote}</span>
              <span className="block text-xs text-stone-500">{copy.log.quoteHelper}</span>
            </span>
          </Link>
          <Button variant="outline" onClick={() => setFinishing((f) => (f ? null : (book?.book ?? null)))}>
            Finished it
          </Button>

          {finishing && (
            <FinishPrompt
              key={finishing.id}
              book={finishing}
              onDone={finishDone}
              onFinished={() => (setWrapped(finishing), finishDone(true))}
              // Finishing from mid-book logs the pages left, today, so the last page counts.
              {...(finishing.id === selected && bookmark !== null && pageCount && bookmark < pageCount
                ? {
                    note: copy.bookmark.finishRest(pageCount - bookmark),
                    beforeFinish: () => logReading.mutateAsync({ bookId: finishing.id, endPage: pageCount }),
                  }
                : {})}
            />
          )}
        </>
      )}

      <nav
        aria-label="More ways to add books"
        className="mt-2 flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface"
      >
        {[
          {
            to: '/add-past',
            icon: BookPlus,
            title: 'Add books you’ve read',
            text: copy.hints.addPast,
          },
          {
            to: '/import',
            icon: Link2,
            title: 'Import from a video or post',
            text: copy.hints.importVideo,
          },
        ].map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className="flex items-center gap-3 p-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{title}</span>
              <span className="block text-sm text-stone-500">{text}</span>
            </span>
            <ChevronRight className="size-5 text-stone-400" aria-hidden />
          </Link>
        ))}
      </nav>
    </section>
  )
}
