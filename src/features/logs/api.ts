import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { requestRecsRefresh } from '@/features/recs/api'
import { supabase } from '@/lib/supabase'
import type { ReadingLog } from '@/types/app'

export type Streak = { current_streak: number; best_streak: number }

export function useMyStreak() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['streak', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('my_streak')
      if (error) throw error
      return (data as Streak[])[0] ?? { current_streak: 0, best_streak: 0 }
    },
  })
}

export function useRecentLogs(days = 84) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['logs', session?.user.id, days],
    enabled: Boolean(session),
    queryFn: async () => {
      const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
      const { data, error } = await supabase!
        .from('reading_logs')
        .select('*, book:books(id,title,authors,cover_url,page_count)')
        .eq('user_id', session!.user.id)
        .gte('log_date', since)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as ReadingLog[]
    },
  })
}

export type LogInput = {
  bookId: string
  /** The page you read up to. Pages read that day are worked out from your bookmark. */
  endPage?: number | null
  /** First log of a book only: where you were before (0 = from the start). */
  startPage?: number | null
  minutes?: number | null
  note?: string
  /** YYYY-MM-DD; today when left out. Up to 30 days back. */
  logDate?: string | null
}

export type LogResult = Streak & {
  /** Null when the page was behind the bookmark and only the bookmark moved back. */
  log_id: string | null
  /** Pages read in this sitting (0 when only the bookmark moved). */
  pages: number
  start_page: number
  end_page: number
  page_count: number | null
  bookmark_moved: boolean
}

export function useLogReading() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async (input: LogInput) => {
      const { data, error } = await supabase!.rpc('log_reading', {
        p_book: input.bookId,
        p_end_page: input.endPage ?? null,
        p_start_page: input.startPage ?? null,
        p_minutes: input.minutes ?? null,
        p_note: input.note ?? null,
        p_log_date: input.logDate ?? null,
      })
      if (error) throw error
      return (data as LogResult[])[0]
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['streak', session?.user.id], {
        current_streak: res.current_streak,
        best_streak: res.best_streak,
      })
      queryClient.invalidateQueries({ queryKey: ['logs'] })
      queryClient.invalidateQueries({ queryKey: ['shelf'] })
      queryClient.invalidateQueries({ queryKey: ['feed'] })
      queryClient.invalidateQueries({ queryKey: ['profile-stats'] })
      // The first log stamps profiles.first_log_at, which retires the first-log card.
      queryClient.invalidateQueries({ queryKey: ['profile', session?.user.id] })
    },
  })
}

/** Moves the bookmark to a page (0 clears it) without logging any pages. */
export function useSetBookmark() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ bookId, page }: { bookId: string; page: number }) => {
      const { error } = await supabase!.rpc('set_bookmark', { p_book: bookId, p_page: page })
      if (error) throw error
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['shelf'] }),
  })
}

/** Marks a book as Read with a rating and posts a "finished" item. */
export function useFinishBook() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async ({ bookId, rating }: { bookId: string; rating: number | null }) => {
      const uid = session!.user.id
      const { error } = await supabase!
        .from('user_books')
        .update({ status: 'read', rating })
        .eq('user_id', uid)
        .eq('book_id', bookId)
      if (error) throw error
      const post = await supabase!
        .from('posts')
        .insert({ user_id: uid, kind: 'finished', book_id: bookId, rating })
      if (post.error) throw post.error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shelf'] })
      queryClient.invalidateQueries({ queryKey: ['feed'] })
      queryClient.invalidateQueries({ queryKey: ['profile-stats'] })
      queryClient.invalidateQueries({ queryKey: ['read-throughs'] })
      void requestRecsRefresh(true)
    },
  })
}

/** Your logs, newest day first, a page at a time. */
export function useMyLogs(limit = 20) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['logs', session?.user.id, 'mine', limit],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('reading_logs')
        .select('*, book:books(id,title,authors,cover_url,page_count)')
        .eq('user_id', session!.user.id)
        .order('log_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit + 1)
      if (error) throw error
      const rows = data as ReadingLog[]
      return { logs: rows.slice(0, limit), more: rows.length > limit }
    },
  })
}

export type LogEdit = {
  logId: string
  /** The page this sitting reached. */
  endPage: number | null
  minutes: number | null
  note: string
  logDate: string
}

function useAfterLogChange() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  return (res: Streak | undefined) => {
    if (res) queryClient.setQueryData(['streak', session?.user.id], res)
    queryClient.invalidateQueries({ queryKey: ['logs'] })
    queryClient.invalidateQueries({ queryKey: ['shelf'] })
    queryClient.invalidateQueries({ queryKey: ['feed'] })
    queryClient.invalidateQueries({ queryKey: ['profile-stats'] })
  }
}

export function useEditLog() {
  const after = useAfterLogChange()
  return useMutation({
    mutationFn: async (e: LogEdit) => {
      const { data, error } = await supabase!.rpc('edit_log', {
        p_log: e.logId,
        p_end_page: e.endPage,
        p_minutes: e.minutes,
        p_note: e.note,
        p_log_date: e.logDate,
      })
      if (error) throw error
      return (data as Streak[])[0]
    },
    onSuccess: after,
  })
}

export function useDeleteLog() {
  const after = useAfterLogChange()
  return useMutation({
    mutationFn: async (logId: string) => {
      const { data, error } = await supabase!.rpc('delete_log', { p_log: logId })
      if (error) throw error
      return (data as Streak[])[0]
    },
    onSuccess: after,
  })
}
