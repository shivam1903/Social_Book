import { Camera, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { BookCover } from '@/features/books/BookCover'
import { useShelf } from '@/features/books/api'
import { FinishPrompt } from './FinishPrompt'
import type { ReadingLog } from '@/types/app'
import { useDeleteLog, useEditLog } from './api'
import { dayLabel, localDateString, shiftDate } from './heatmapData'
import { copy } from '@/copy'

/** Your reading logs. Each one can be edited (day, page reached, minutes, note), deleted, or get a quote. */
export function LogList({ logs, editId }: { logs: ReadingLog[]; editId?: string | null }) {
  const [editing, setEditing] = useState<string | null>(editId ?? null)
  // An edit that reached the last page of a book still on Reading asks "Finished it?".
  const [finishing, setFinishing] = useState<NonNullable<ReadingLog['book']> | null>(null)
  const { data: shelf = [] } = useShelf()
  useEffect(() => {
    setEditing(editId ?? null)
  }, [editId])
  if (!logs.length) return <p className="text-sm text-stone-500">{copy.empty.diary}</p>
  return (
    <>
      {finishing && (
        <FinishPrompt
          key={finishing.id}
          book={finishing}
          onDone={() => setFinishing(null)}
          className="mb-3 flex flex-col items-center gap-3 rounded-2xl border border-stone-200 bg-surface p-4"
        />
      )}
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
        {logs.map((log) =>
          editing === log.id ? (
            <LogEditor
              key={log.id}
              log={log}
              onDone={(endPage) => {
                setEditing(null)
                // Only books still on Reading (or not loaded yet) get asked.
                const entry = shelf.find((s) => s.book_id === log.book_id)
                const reading = !entry || entry.status === 'reading'
                const count = entry?.page_count_override ?? log.book?.page_count
                if (log.book && endPage != null && count && endPage >= count && reading)
                  setFinishing(log.book)
              }}
            />
          ) : (
            <LogRow key={log.id} log={log} onEdit={() => setEditing(log.id)} />
          ),
        )}
      </ul>
    </>
  )
}

function amount(log: ReadingLog): string {
  return [
    log.pages && `${log.pages} ${log.pages === 1 ? 'page' : 'pages'}`,
    log.minutes && `${log.minutes} min`,
    log.end_page != null && log.end_page > 0 && `up to page ${log.end_page}`,
  ]
    .filter(Boolean)
    .join(', ')
}

function LogRow({ log, onEdit }: { log: ReadingLog; onEdit: () => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-testid="my-log">
      {log.book && <BookCover book={log.book} className="w-10 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{dayLabel(log.log_date)}</p>
        <p className="font-book truncate font-semibold">{log.book?.title ?? 'A book'}</p>
        <p className="text-sm text-stone-600">{amount(log)}</p>
        {log.note && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{log.note}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit log for ${log.book?.title ?? 'book'} on ${dayLabel(log.log_date)}`}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50"
        >
          <Pencil className="size-3.5" aria-hidden /> Edit
        </button>
        <Link
          to={`/quote/new?book=${log.book_id}`}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-sm text-stone-600 hover:bg-stone-100"
        >
          <Camera className="size-3.5" aria-hidden /> Quote
        </Link>
      </div>
    </li>
  )
}

function LogEditor({
  log,
  onDone,
}: {
  log: ReadingLog
  /** endPage: the page the saved edit reached; undefined when nothing was saved. */
  onDone: (endPage?: number | null) => void
}) {
  const { profile } = useAuth()
  const edit = useEditLog()
  const remove = useDeleteLog()
  const today = localDateString(
    new Date(),
    profile?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const earliest = [log.log_date, shiftDate(today, -30)].sort()[0]
  const [date, setDate] = useState(log.log_date)
  const [endPage, setEndPage] = useState(log.end_page ? String(log.end_page) : '')
  const [minutes, setMinutes] = useState(log.minutes ? String(log.minutes) : '')
  const [note, setNote] = useState(log.note ?? '')
  const [confirming, setConfirming] = useState(false)
  const ref = useRef<HTMLLIElement>(null)
  // Braces matter: newer browsers return a Promise from scrollIntoView, which React would
  // otherwise take for a cleanup function.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center' })
  }, [])

  const num = (s: string) => (s.trim() && Number(s) > 0 ? Math.round(Number(s)) : null)
  const valid = (num(endPage) ?? num(minutes)) !== null && date >= earliest && date <= today

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    await edit.mutateAsync({
      logId: log.id,
      endPage: num(endPage),
      minutes: num(minutes),
      note,
      logDate: date,
    })
    onDone(num(endPage))
  }

  const error = edit.error ?? remove.error
  return (
    <li ref={ref} className="bg-brand-50/40 px-4 py-3" data-testid="log-editor">
      <form onSubmit={save} className="flex flex-col gap-3">
        <p className="font-book font-semibold">{log.book?.title ?? 'A book'}</p>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Day
          <Input
            type="date"
            value={date}
            min={earliest}
            max={today}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Up to page
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={20000}
              value={endPage}
              onChange={(e) => setEndPage(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Minutes
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Note
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            className="rounded-xl border border-stone-300 bg-surface p-3 font-normal outline-none focus:border-brand-500"
          />
        </label>
        {(() => {
          // Live "That's N pages" from where the bookmark was before this sitting.
          const typed = num(endPage)
          const from = log.start_page ?? null
          if (typed === null || from === null || typed <= from) return null
          return (
            <p role="note" data-testid="edit-preview" className="text-sm text-brand-700">
              {copy.log.pagesToday(typed - from, false)}
            </p>
          )
        })()}
        {log.start_page != null && log.start_page > 0 && (
          <p className="text-xs text-stone-500">
            The bookmark was on page {log.start_page} before this sitting. We count the pages from there.
          </p>
        )}
        {error && <p className="text-sm text-red-700">{error.message}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={!valid || edit.isPending}>
            {edit.isPending ? copy.saving.logEdit : 'Save'}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onDone()}>
            Cancel
          </Button>
          <Link
            to={`/quote/new?book=${log.book_id}`}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-sm text-stone-700 hover:bg-surface"
          >
            <Camera className="size-4" aria-hidden /> Add a quote
          </Link>
          <span className="flex-1" />
          {confirming ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-red-300 text-red-700"
              disabled={remove.isPending}
              onClick={async () => {
                await remove.mutateAsync(log.id)
                onDone()
              }}
            >
              Delete for good
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex items-center gap-1 rounded-full px-2 py-1 text-sm text-red-700 hover:bg-red-50"
            >
              <Trash2 className="size-4" aria-hidden /> Delete
            </button>
          )}
        </div>
      </form>
    </li>
  )
}
