import { BookOpen, Check, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { BookCover } from '@/features/books/BookCover'
import { cn } from '@/lib/utils'
import type { ReadingLog, ShelfItem } from '@/types/app'
import { buildHeatmap, datedReadDays, heatLevel, localDateString } from './heatmapData'
import { copy } from '@/copy'

const LEVEL = ['bg-stone-200', 'bg-brand-100', 'bg-mark-300', 'bg-brand-500', 'bg-brand-700']

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const monthOf = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })

/** The month name over week column i: the month whose 1st falls in that week (and the first column). */
function monthLabel(cols: { date: string }[][], i: number): string {
  const first = cols[i].find((c) => c.date.endsWith('-01'))
  if (first) return monthOf(first.date)
  return i === 0 && !cols[1]?.some((c) => c.date.endsWith('-01')) ? monthOf(cols[0][0].date) : ''
}

const longDay = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })

/**
 * The last 12 weeks of reading. Tap a day to see what you read on it: each session
 * (book, pages or minutes, note) and any book you finished that day.
 */
export function Heatmap({
  logs,
  timeZone,
  finished = [],
}: {
  logs: ReadingLog[]
  timeZone: string
  /** Shelf entries marked Read; ones with an exact finish day show on that day. */
  finished?: ShelfItem[]
}) {
  const today = localDateString(new Date(), timeZone)
  // Past reads added with exact dates count as reading days, like they do for the streak.
  const readDays = datedReadDays(finished, timeZone)
  const cols = buildHeatmap(logs, today, 12, readDays)
  const [open, setOpen] = useState<string | null>(null)

  const dayLogs = open ? logs.filter((l) => l.log_date === open) : []
  const dayFinished = open ? (readDays.get(open) ?? []) : []

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-center gap-1.5">
        {/* Day names down the side, Monday first like the grid. */}
        <div className="flex flex-col gap-1 pt-5 text-[10px] leading-[18px] text-stone-500" aria-hidden>
          {DAYS.map((d) => (
            <span key={d} className="h-[18px]">
              {d}
            </span>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          {/* A month name over the first week that starts in it. */}
          <div className="flex h-4 gap-1 text-[10px] leading-4 text-stone-500" aria-hidden>
            {cols.map((_, i) => (
              <span key={i} className="w-[18px] overflow-visible whitespace-nowrap">
                {monthLabel(cols, i)}
              </span>
            ))}
          </div>
          <div className="flex gap-1" role="group" aria-label="Reading activity for the last 12 weeks">
            {cols.map((col, i) => (
              <div key={i} className="flex flex-col gap-1">
                {col.map((c) =>
                  c.future ? (
                    <span key={c.date} className="size-[18px]" aria-hidden />
                  ) : (
                    <button
                      key={c.date}
                      type="button"
                      aria-label={`${longDay(c.date)}: ${c.amount ? `${c.amount} read` : c.read ? 'read' : 'no reading'}`}
                      aria-pressed={open === c.date}
                      onClick={() => setOpen(open === c.date ? null : c.date)}
                      className={cn(
                        'size-[18px] rounded-[4px] transition-transform',
                        // A dated past read has no page count: show it as a solid reading day, not the
                        // palest shade, which is hard to tell from an empty day.
                        LEVEL[Math.max(heatLevel(c.amount), c.read ? 3 : 0)],
                        c.date === today && 'ring-1 ring-stone-400 ring-offset-1',
                        open === c.date && 'scale-110 ring-2 ring-brand-600 ring-offset-1',
                      )}
                    />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {open && (
        <section
          aria-label={`Reading on ${longDay(open)}`}
          className="rounded-2xl border border-stone-200 bg-paper p-3"
          data-testid="day-card"
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-book font-semibold">{open === today ? 'Today' : longDay(open)}</h3>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(null)}
              className="-m-1 rounded-full p-1 text-stone-500"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          {dayLogs.length === 0 && dayFinished.length === 0 ? (
            <p className="mt-1 text-sm text-stone-500">
              {copy.empty.heatmapDay}{' '}
              <Link to="/log" className="font-medium text-brand-600">
                Log a session
              </Link>
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {dayLogs.map((l) => (
                <li key={l.id} className="flex gap-3">
                  {l.book ? (
                    <Link to={`/book/${l.book_id}`} className="shrink-0">
                      <BookCover book={l.book} className="w-10" />
                    </Link>
                  ) : (
                    <BookOpen className="size-5 text-stone-400" aria-hidden />
                  )}
                  <div className="min-w-0 text-sm">
                    <p className="font-book line-clamp-1 font-semibold">{l.book?.title ?? 'A book'}</p>
                    <p className="text-stone-600">
                      {[
                        l.pages && `${l.pages} pages`,
                        l.minutes && `${l.minutes} min`,
                        l.end_page && `up to page ${l.end_page}`,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    {l.note && <p className="mt-0.5 italic text-stone-600">“{l.note}”</p>}
                  </div>
                </li>
              ))}
              {dayFinished.map(({ read: f, last }) => (
                <li key={f.book_id} className="flex gap-3">
                  <Link to={`/book/${f.book_id}`} className="shrink-0">
                    <BookCover book={f.book} className="w-10" />
                  </Link>
                  <div className="min-w-0 text-sm">
                    <p className="font-book line-clamp-1 font-semibold">{f.book.title}</p>
                    {last ? (
                      <p className="flex items-center gap-1 font-medium text-brand-600">
                        <Check className="size-4" aria-hidden /> Finished
                      </p>
                    ) : (
                      <p className="text-stone-600">Reading</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
