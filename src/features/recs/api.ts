import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { queryClient } from '@/lib/queryClient'
import { supabase } from '@/lib/supabase'
import type { Book } from '@/types/app'

export type Rec = {
  book_id: string
  list: 'up_next' | 'discover'
  rank: number
  fit: number
  source: 'friend' | 'video' | 'taste'
  reason: string | null
  generated_at: string
  book: Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'>
}

const DEBOUNCE_MS = 2 * 60_000
let lastRun = 0
let inFlight: Promise<void> | null = null

/**
 * Ask the server to rebuild the For you list. Background shelf changes are
 * debounced to once per 2 minutes; taste edits and ratings pass force.
 */
export function requestRecsRefresh(force = false): Promise<void> {
  if (!supabase) return Promise.resolve()
  if (!force && Date.now() - lastRun < DEBOUNCE_MS) return Promise.resolve()
  if (inFlight) return inFlight
  lastRun = Date.now()
  inFlight = supabase.functions
    .invoke('refresh-recs', { body: { force } })
    .then(() => queryClient.invalidateQueries({ queryKey: ['recs-list'] }))
    .finally(() => {
      inFlight = null
    })
  return inFlight
}

export function useRecs() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['recs-list', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('recommendations')
        .select('book_id,list,rank,fit,source,reason,generated_at,book:books(id,title,authors,cover_url)')
        .eq('user_id', session!.user.id)
        .order('rank')
      if (error) throw error
      return data as unknown as Rec[]
    },
  })
}

export function useRefreshRecs() {
  return useMutation({ mutationFn: () => requestRecsRefresh(true) })
}

export function useDismiss() {
  const { session } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (bookId: string) => {
      const { error } = await supabase!
        .from('dismissed_books')
        .upsert({ user_id: session!.user.id, book_id: bookId })
      if (error) throw error
    },
    onMutate: (bookId) => {
      qc.setQueryData<Rec[]>(['recs-list', session?.user.id], (old) =>
        old?.filter((r) => r.book_id !== bookId),
      )
    },
    onSuccess: () => void requestRecsRefresh(),
  })
}
