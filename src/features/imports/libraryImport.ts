import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { readWhenColumns } from '@/features/books/readWhen'
import { requestRecsRefresh } from '@/features/recs/api'
import { invoke } from '@/lib/invoke'
import { supabase } from '@/lib/supabase'
import type { ShelfStatus } from '@/types/app'
import type { LibraryRow } from './library'

type Found = { i: number; book_id: string | null; state: 'found' | 'missing' | 'later' }

export type ImportProgress = {
  done: number
  total: number
  added: number
  updated: number
  already: number
  missing: LibraryRow[]
  /** Books this import put on Reading, so we can ask where you are in them. */
  reading: string[]
  finished: boolean
}

const BATCH = 20
const TRIES = 3
// When one book appears twice (two editions), keep the further-along shelf.
const RANK: Record<ShelfStatus, number> = { want: 0, paused: 1, reading: 2, dnf: 3, read: 4 }

const noon = (day: string) => `${day}T12:00:00Z`

/** The user_books columns for one exported row. */
export function shelfColumns(r: LibraryRow) {
  const dates =
    r.status === 'read'
      ? readWhenColumns(r.readOn ? { kind: 'day', day: r.readOn } : { kind: 'unknown' })
      : {}
  return {
    status: r.status,
    rating: r.rating,
    review: r.review,
    ...dates,
    ...(r.addedOn ? { added_at: noon(r.addedOn) } : {}),
  }
}

/**
 * Imports an export in batches: the server finds each book (titles, authors and ISBNs only),
 * then this writes the reader's own shelf rows. Books already on a shelf stay as they are,
 * except a Want to read one moves to the exported shelf.
 */
export function useLibraryImport() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(rows: LibraryRow[]) {
    const uid = session!.user.id
    setError(null)
    const p: ImportProgress = {
      done: 0,
      total: rows.length,
      added: 0,
      updated: 0,
      already: 0,
      missing: [],
      reading: [],
      finished: false,
    }
    setProgress({ ...p })
    const tries = new Map<number, number>()
    let queue = rows.map((_, i) => i)
    const seen = new Set<string>()
    try {
      while (queue.length) {
        const batch = queue.slice(0, BATCH)
        queue = queue.slice(BATCH)
        const { results } = await invoke<{ results: Found[] }>('import-library', {
          items: batch.map((i) => ({
            i,
            title: rows[i].title,
            author: rows[i].author,
            isbn13: rows[i].isbn13,
          })),
        })
        const byBook = new Map<string, LibraryRow>()
        for (const r of results) {
          const row = rows[r.i]
          if (r.state === 'later' && (tries.get(r.i) ?? 0) < TRIES) {
            tries.set(r.i, (tries.get(r.i) ?? 0) + 1)
            queue.push(r.i)
            continue
          }
          p.done++
          if (!r.book_id) {
            p.missing.push(row)
            continue
          }
          const prev = byBook.get(r.book_id)
          if (seen.has(r.book_id) && !prev) {
            p.already++
            continue
          }
          if (!prev || RANK[row.status] > RANK[prev.status]) byBook.set(r.book_id, row)
          else p.already++
        }
        if (byBook.size) await writeShelf(uid, byBook, p)
        for (const id of byBook.keys()) seen.add(id)
        setProgress({ ...p })
      }
      p.finished = true
      setProgress({ ...p })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      void qc.invalidateQueries({ queryKey: ['shelf'] })
      void qc.invalidateQueries({ queryKey: ['streak'] })
      if (p.added || p.updated) void requestRecsRefresh(true)
    }
  }

  return { run, progress, error, reset: () => setProgress(null) }
}

async function writeShelf(uid: string, byBook: Map<string, LibraryRow>, p: ImportProgress) {
  const ids = [...byBook.keys()]
  const { data: existing, error: readErr } = await supabase!
    .from('user_books')
    .select('book_id,status,rating')
    .eq('user_id', uid)
    .in('book_id', ids)
  if (readErr) throw readErr
  const have = new Map((existing ?? []).map((e) => [e.book_id as string, e]))
  const fresh = ids.filter((id) => !have.has(id))
  if (fresh.length) {
    const { error } = await supabase!.from('user_books').insert(
      fresh.map((book_id) => ({
        user_id: uid,
        book_id,
        source: 'import',
        ...shelfColumns(byBook.get(book_id)!),
      })),
    )
    if (error) throw error
    p.added += fresh.length
    p.reading.push(...fresh.filter((id) => byBook.get(id)!.status === 'reading'))
  }
  for (const id of ids.filter((id) => have.has(id))) {
    const row = byBook.get(id)!
    const now = have.get(id)!
    if (now.status !== 'want' || row.status === 'want') {
      p.already++
      continue
    }
    const { added_at: _added, ...cols } = shelfColumns(row)
    const { error } = await supabase!
      .from('user_books')
      .update({ ...cols, rating: now.rating ?? cols.rating })
      .eq('user_id', uid)
      .eq('book_id', id)
    if (error) throw error
    p.updated++
    if (row.status === 'reading') p.reading.push(id)
  }
}
