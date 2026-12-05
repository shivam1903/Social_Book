import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { requestRecsRefresh } from '@/features/recs/api'
import { supabase } from '@/lib/supabase'
import type { Book } from '@/types/app'

export type ImportItem = {
  id: string
  import_id: string
  title_guess: string
  author_guess: string | null
  confidence: number | null
  book_id: string | null
  fit_score: number | null
  added: boolean
  book: Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'> | null
}

export type ImportInput =
  | { youtubeUrl: string; deep?: boolean }
  | { imageBase64: string; mimeType: string; ocrHint?: string }
  | { text: string }

export type ImportResult = { import_id: string; items: ImportItem[]; note: string | null }

export function useRunImport() {
  return useMutation({
    mutationFn: async (input: ImportInput) => {
      const { data, error } = await supabase!.functions.invoke('import-media', { body: input })
      if (error) {
        // Surface the function's own message (rate limit, bad link…).
        const ctx = (error as { context?: Response }).context
        const msg = ctx ? ((await ctx.json().catch(() => null))?.error as string | undefined) : undefined
        throw new Error(msg ?? error.message)
      }
      return data as ImportResult
    },
  })
}

export function useAddImported() {
  const { session } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (items: ImportItem[]) => {
      const uid = session!.user.id
      const rows = items.filter((i) => i.book_id)
      if (!rows.length) return
      // Don't overwrite books already on a shelf.
      const { error } = await supabase!.from('user_books').upsert(
        rows.map((i) => ({ user_id: uid, book_id: i.book_id!, status: 'want', source: 'video' })),
        { onConflict: 'user_id,book_id', ignoreDuplicates: true },
      )
      if (error) throw error
      const mark = await supabase!
        .from('import_items')
        .update({ added: true })
        .in(
          'id',
          rows.map((i) => i.id),
        )
      if (mark.error) throw mark.error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shelf'] })
      qc.invalidateQueries({ queryKey: ['book-origin'] })
      void requestRecsRefresh(true)
    },
  })
}

/** Where a shelved book came from, if it was imported from a link. */
export function useBookOrigin(bookId: string | undefined) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['book-origin', bookId],
    enabled: Boolean(bookId && session),
    queryFn: async () => {
      const { data } = await supabase!
        .from('import_items')
        .select('added, import:imports(kind,url,created_at)')
        .eq('book_id', bookId!)
        .eq('added', true)
        .limit(1)
      const row = data?.[0] as unknown as
        { import: { kind: string; url: string | null; created_at: string } } | undefined
      return row?.import ?? null
    },
  })
}

export async function fileToBase64(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}
