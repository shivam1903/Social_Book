import { Camera, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { BookCover } from '@/features/books/BookCover'
import type { ReadingLog } from '@/types/app'
import { useDeleteLog, useEditLog } from './api'
import { dayLabel, localDateString, shiftDate } from './heatmapData'

/** Your reading logs. Each one can be edited (day, pages or minutes, note), deleted, or get a quote. */
export function LogList({ logs, editId }: { logs: ReadingLog[]; editId?: string | null }) {
  const [editing, setEditing] = useState<string | null>(editId ?? null)
  useEffect(() => {
    setEditing(editId ?? null)
  }, [editId])
  if (!logs.length)
    return (
      <p className="text-sm text-stone-500">
        Your reading diary is a fresh notebook. Log a session and the first entry appears here.
      </p>
    )
  return (
    <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
      {logs.map((log) =>
        editing === log.id ? (
          <LogEditor key={log.id} log={log} onDone={() => setEditing(null)} />
        ) : (
          <LogRow key={log.id} log={log} onEdit={() => setEditing(log.id)} />
        ),
      )}
    </ul>
  )
}

function amount(log: ReadingLog): string {
  return [log.pages && `${log.pages} pages`, log.minutes && `${log.minutes} min`].filter(Boolean).join(', ')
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

function LogEditor({ log, onDone }: { log: ReadingLog; onDone: () => void }) {
  const { profile } = useAuth()
  const edit = useEditLog()
  const remove = useDeleteLog()
  const today = localDateString(
    new Date(),
    profile?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const earliest = [log.log_date, shiftDate(today, -30)].sort()[0]
  const [date, setDate] = useState(log.log_date)
  const [pages, setPages] = useState(log.pages ? String(log.pages) : '')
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
  const valid = (num(pages) ?? num(minutes)) !== null && date >= earliest && date <= today

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    await edit.mutateAsync({ logId: log.id, pages: num(pages), minutes: num(minutes), note, logDate: date })
    onDone()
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
            Pages
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={2000}
              value={pages}
              onChange={(e) => setPages(e.target.value)}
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
        {error && <p className="text-sm text-red-700">{error.message}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={!valid || edit.isPending}>
            {edit.isPending ? 'Inking it in…' : 'Save'}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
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
