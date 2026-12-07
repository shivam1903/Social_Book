import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { requestRecsRefresh } from '@/features/recs/api'
import { invoke } from '@/lib/invoke'
import { supabase } from '@/lib/supabase'
import type { Book, BookSource, ShelfStatus } from '@/types/app'
import { readWhenColumns, type ReadWhen } from './readWhen'

export type SeriesResult = {
  series: string | null
  author: string | null
  books: { position: number; title: string; book: Book | null }[]
}

export function useSeriesLookup() {
  return useMutation({
    meta: { quiet: true },
    // The first lookup of a long series leans on two slow services; one quiet retry rides out
    // most hiccups before the reader sees an error.
    retry: 1,
    retryDelay: 1500,
    mutationFn: (name: string) => invoke<SeriesResult>('series-books', { name }),
  })
}

export type PhotoFind = { title: string; author: string | null; book: Book | null }

/** Reads one photo of the user's books (covers or spines). */
export function useShelfPhoto() {
  return useMutation({
    meta: { quiet: true },
    mutationFn: async (file: Blob) => {
      const { default: imageCompression } = await import('browser-image-compression')
      // Spine text is small: keep more pixels than a screenshot needs.
      const small = await imageCompression(file as File, {
        maxSizeMB: 1.5,
        maxWidthOrHeight: 2200,
        fileType: 'image/jpeg',
      })
      const { fileToBase64 } = await import('@/features/imports/api')
      const res = await invoke<{
        items: { title_guess: string; author_guess: string | null; book: Book | null }[]
        note: string | null
      }>('import-media', { mode: 'shelf', mimeType: 'image/jpeg', imageBase64: await fileToBase64(small) })
      return {
        note: res.note,
        found: res.items.map((i) => ({ title: i.title_guess, author: i.author_guess, book: i.book })),
      }
    },
  })
}

/** Puts many books on a shelf at once, with when they were read. */
export function useAddPastReads() {
  const { session } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      bookIds,
      status,
      when,
      source,
    }: {
      bookIds: string[]
      status: ShelfStatus
      when: ReadWhen
      source: BookSource
    }) => {
      const uid = session!.user.id
      const dates = status === 'read' ? readWhenColumns(when) : {}
      const { data: existing, error: readErr } = await supabase!
        .from('user_books')
        .select('book_id,status')
        .eq('user_id', uid)
        .in('book_id', bookIds)
      if (readErr) throw readErr
      const have = new Map((existing ?? []).map((e) => [e.book_id, e.status as ShelfStatus]))
      // New books get inserted; ones already shelved move forward (Want -> Reading -> Read),
      // and a Read book can move back to Reading for a re-read. Nothing moves back to Want.
      const fresh = bookIds.filter((id) => !have.has(id))
      // A book already on Read gets the dates you just chose (adding it again is how you fix them).
      const upgrade = bookIds.filter(
        (id) => have.has(id) && status !== 'want' && (have.get(id) !== status || status === 'read'),
      )
      if (fresh.length) {
        const { error } = await supabase!
          .from('user_books')
          .insert(fresh.map((book_id) => ({ user_id: uid, book_id, status, source, ...dates })))
        if (error) throw error
      }
      if (upgrade.length) {
        const { error } = await supabase!
          .from('user_books')
          .update({ status, ...dates })
          .eq('user_id', uid)
          .in('book_id', upgrade)
        if (error) throw error
      }
      return { added: fresh.length, updated: upgrade.length }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shelf'] })
      // Dated reads count toward the streak.
      qc.invalidateQueries({ queryKey: ['streak'] })
      void requestRecsRefresh(true)
    },
  })
}
