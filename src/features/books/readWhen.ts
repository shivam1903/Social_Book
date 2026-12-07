import type { ReadPrecision, UserBook } from '@/types/app'

/** When a past read happened, as precisely as the reader remembers. */
export type ReadWhen =
  | { kind: 'unknown' }
  | { kind: 'year'; year: string } // YYYY
  | { kind: 'month'; month: string } // YYYY-MM (older entries; new ones use a year)
  | { kind: 'range'; from: string; to: string } // YYYY-MM-DD
  | { kind: 'day'; day: string } // YYYY-MM-DD

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const isoMonth = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
// Noon UTC keeps the calendar day the same in every time zone.
const at = (day: string) => `${day}T12:00:00Z`

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`
}

/** Problems with the chosen dates, or null when they're fine. */
export function validateReadWhen(w: ReadWhen, today = new Date()): string | null {
  const now = isoDay(today)
  if (w.kind === 'year') {
    if (!/^\d{4}$/.test(w.year)) return 'Pick a year.'
    if (Number(w.year) > today.getFullYear()) return 'That year is in the future.'
  }
  if (w.kind === 'month') {
    if (!/^\d{4}-\d{2}$/.test(w.month)) return 'Pick a month.'
    if (w.month > isoMonth(today)) return 'That month is in the future.'
  }
  if (w.kind === 'day') {
    if (!w.day) return 'Pick a date.'
    if (w.day > now) return 'That date is in the future.'
  }
  if (w.kind === 'range') {
    if (!w.from || !w.to) return 'Pick a start and an end date.'
    if (w.from > w.to) return 'The start date is after the end date.'
    if (w.to > now) return 'The end date is in the future.'
  }
  return null
}

/** Columns for user_books. */
export function readWhenColumns(w: ReadWhen): {
  read_precision: ReadPrecision
  started_at: string | null
  finished_at: string | null
} {
  switch (w.kind) {
    case 'unknown':
      return { read_precision: 'unknown', started_at: null, finished_at: null }
    case 'year': {
      // This year ends today: a finish date in the future would count as unread.
      const end = `${w.year}-12-31` > isoDay(new Date()) ? isoDay(new Date()) : `${w.year}-12-31`
      return { read_precision: 'year', started_at: at(`${w.year}-01-01`), finished_at: at(end) }
    }
    case 'month':
      return {
        read_precision: 'month',
        started_at: at(`${w.month}-01`),
        finished_at: at(lastDayOfMonth(w.month)),
      }
    case 'range':
      return { read_precision: 'range', started_at: at(w.from), finished_at: at(w.to) }
    case 'day':
      return { read_precision: 'day', started_at: null, finished_at: at(w.day) }
  }
}

/** The ReadWhen a shelf entry represents (for editing). */
export function readWhenOf(e: Pick<UserBook, 'read_precision' | 'started_at' | 'finished_at'>): ReadWhen {
  const day = (ts: string | null) => (ts ? ts.slice(0, 10) : '')
  if (e.read_precision === 'unknown' || !e.finished_at) return { kind: 'unknown' }
  if (e.read_precision === 'year') return { kind: 'year', year: e.finished_at.slice(0, 4) }
  if (e.read_precision === 'month') return { kind: 'month', month: e.finished_at.slice(0, 7) }
  if (e.read_precision === 'range') return { kind: 'range', from: day(e.started_at), to: day(e.finished_at) }
  return { kind: 'day', day: day(e.finished_at) }
}

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "Read Mar 2024", "Read 3 Mar 2024 – 20 Apr 2024", "Read 12 Mar 2024", or null if unknown. */
export function readWhenLabel(
  e: Pick<UserBook, 'read_precision' | 'started_at' | 'finished_at'>,
): string | null {
  const w = readWhenOf(e)
  if (w.kind === 'unknown') return null
  if (w.kind === 'year') return `Read in ${w.year}`
  if (w.kind === 'month') return `Read ${MONTH.format(new Date(at(`${w.month}-01`)))}`
  if (w.kind === 'range')
    return w.from === w.to
      ? `Read ${DAY.format(new Date(at(w.to)))}`
      : `Read ${DAY.format(new Date(at(w.from)))} – ${DAY.format(new Date(at(w.to)))}`
  return `Read ${DAY.format(new Date(at(w.day)))}`
}
