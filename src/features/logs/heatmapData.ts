/** Formats a Date as YYYY-MM-DD in the given IANA time zone. */
export function localDateString(d: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
  return parts // en-CA formats as YYYY-MM-DD
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type HeatCell = { date: string; amount: number; future: boolean; read: boolean }

type DatedRead = {
  status: string
  read_precision: string | null
  started_at: string | null
  finished_at: string | null
}

/**
 * Days covered by past reads added with exact dates, mirroring public.reading_days: an exact
 * day counts that day, a range counts every day in it (up to a year). Month-only and undated
 * reads count no days. `last` is true on the day the book was finished.
 */
export function datedReadDays<T extends DatedRead>(
  reads: T[],
  timeZone: string,
): Map<string, { read: T; last: boolean }[]> {
  const days = new Map<string, { read: T; last: boolean }[]>()
  const add = (day: string, read: T, last: boolean) =>
    days.set(day, [...(days.get(day) ?? []), { read, last }])
  for (const r of reads) {
    if (r.status !== 'read' || !r.finished_at) continue
    const end = localDateString(new Date(r.finished_at), timeZone)
    if (r.read_precision === 'day') add(end, r, true)
    if (r.read_precision === 'range' && r.started_at) {
      let day = localDateString(new Date(r.started_at), timeZone)
      for (let n = 0; day <= end && n <= 366; n++, day = addDays(day, 1)) add(day, r, day === end)
    }
  }
  return days
}

/**
 * 12 columns (weeks) x 7 rows (Mon..Sun) ending with the week of `today`.
 * amount = pages, or minutes when no pages, summed per day.
 */
export function buildHeatmap(
  logs: { log_date: string; pages: number | null; minutes: number | null }[],
  today: string,
  weeks = 12,
  /** Days with a dated past read: shown as read even with no pages logged. */
  readDays: ReadonlySet<string> | ReadonlyMap<string, unknown> = new Set(),
): HeatCell[][] {
  const totals = new Map<string, number>()
  for (const l of logs) totals.set(l.log_date, (totals.get(l.log_date) ?? 0) + (l.pages ?? l.minutes ?? 0))
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 // Mon=0
  const start = addDays(today, -dow - (weeks - 1) * 7)
  const cols: HeatCell[][] = []
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = []
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d)
      const amount = totals.get(date) ?? 0
      col.push({ date, amount, future: date > today, read: amount > 0 || readDays.has(date) })
    }
    cols.push(col)
  }
  return cols
}

export function heatLevel(amount: number): 0 | 1 | 2 | 3 | 4 {
  if (amount <= 0) return 0
  if (amount < 10) return 1
  if (amount < 30) return 2
  if (amount < 60) return 3
  return 4
}

export function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "Tue 3 Dec" for a YYYY-MM-DD day. */
export function dayLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}
