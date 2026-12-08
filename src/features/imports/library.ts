import type { ShelfStatus } from '@/types/app'

/** One book from a Goodreads or StoryGraph export, ready for the shelf. */
export type LibraryRow = {
  title: string
  author: string
  isbn13: string | null
  status: ShelfStatus
  /** 1 to 5, or null when not rated. */
  rating: number | null
  /** YYYY-MM-DD the book was finished, when the export has it. */
  readOn: string | null
  /** YYYY-MM-DD it was added there. */
  addedOn: string | null
  review: string | null
}

export type LibrarySource = 'goodreads' | 'storygraph'

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      if (row.some((f) => f !== '')) rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  row.push(field)
  if (row.some((f) => f !== '')) rows.push(row)
  return rows
}

/** "2023/05/14" or "2023-05-14" -> "2023-05-14"; anything else -> null. */
export function exportDate(v: string | undefined): string | null {
  const m = (v ?? '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (!m) return null
  const day = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  return Number.isNaN(Date.parse(day)) ? null : day
}

/** Goodreads wraps ISBNs as ="9780439023481". */
function isbn13(v: string | undefined): string | null {
  const d = (v ?? '').replace(/\D/g, '')
  return d.length === 13 ? d : null
}

function rating(v: string | undefined): number | null {
  const n = Number(v)
  // StoryGraph allows quarter stars; our shelf has half stars.
  return Number.isFinite(n) && n > 0 ? Math.min(5, Math.max(0.5, Math.round(n * 2) / 2)) : null
}

/** Goodreads reviews are HTML. */
function plain(v: string | undefined): string | null {
  const t = (v ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
  return t ? t.slice(0, 2000) : null
}

/** A shelf name from either app: read, currently-reading, to-read, did-not-finish, paused, or a custom one. */
export function shelfStatus(v: string | undefined): ShelfStatus {
  const s = (v ?? '').toLowerCase().trim()
  if (s === 'read') return 'read'
  if (s === 'currently-reading' || s === 'reading') return 'reading'
  if (/did-?not-?finish|\bdnf\b|abandon|gave-?up|not-?finished/.test(s)) return 'dnf'
  if (/pause|on-?hold|hiatus/.test(s)) return 'paused'
  return 'want'
}

/** Reads an export file from Goodreads or StoryGraph. Throws a readable message for anything else. */
export function parseLibrary(text: string): { source: LibrarySource; rows: LibraryRow[] } {
  const [head, ...body] = parseCsv(text)
  const cols = (head ?? []).map((h) => h.trim())
  const col = (r: string[], name: string) => r[cols.indexOf(name)]
  let source: LibrarySource
  let rows: LibraryRow[]
  if (cols.includes('Exclusive Shelf') && cols.includes('Title')) {
    source = 'goodreads'
    rows = body.map((r) => ({
      title: col(r, 'Title')?.trim() ?? '',
      author: col(r, 'Author')?.trim() ?? '',
      isbn13: isbn13(col(r, 'ISBN13')),
      status: shelfStatus(col(r, 'Exclusive Shelf')),
      rating: rating(col(r, 'My Rating')),
      readOn: exportDate(col(r, 'Date Read')),
      addedOn: exportDate(col(r, 'Date Added')),
      review: plain(col(r, 'My Review')),
    }))
  } else if (cols.includes('Read Status') && cols.includes('Title')) {
    source = 'storygraph'
    rows = body.map((r) => ({
      title: col(r, 'Title')?.trim() ?? '',
      author: (col(r, 'Authors') ?? '').split(',')[0].trim(),
      isbn13: isbn13(col(r, 'ISBN/UID')),
      status: shelfStatus(col(r, 'Read Status')),
      rating: rating(col(r, 'Star Rating')),
      readOn: exportDate(col(r, 'Last Date Read')),
      addedOn: exportDate(col(r, 'Date Added')),
      review: plain(col(r, 'Review')),
    }))
  } else
    throw new Error(
      'That file doesn’t look like a Goodreads or StoryGraph export. Pick the .csv file the app emailed or downloaded for you.',
    )
  return { source, rows: rows.filter((r) => r.title) }
}

export function countLibrary(rows: LibraryRow[]): Record<ShelfStatus, number> {
  const out: Record<ShelfStatus, number> = { want: 0, reading: 0, read: 0, paused: 0, dnf: 0 }
  for (const r of rows) out[r.status]++
  return out
}
