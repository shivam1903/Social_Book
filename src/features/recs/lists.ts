import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { invoke } from '@/lib/invoke'
import { queryClient } from '@/lib/queryClient'
import { supabase } from '@/lib/supabase'
import type { Book } from '@/types/app'

/** One list request: any genres and moods (up to 3 each) plus the reader's own words. */
export type ListQuery = { genres: string[]; moods: string[]; ask: string }

export const MAX_PICKS = 3

export type ListItem = {
  book_id: string
  reason: string
  fit: number | null
  /** 'gemini': suggested by Gemini from outside the closest matches. */
  by: 'match' | 'gemini'
  book: Book
}

export type RecList = {
  key: string
  kind: 'genre' | 'mood' | 'ask' | 'mix'
  title: string
  prompt: string | null
  request: ListQuery | null
  curated: boolean
  created_at: string
  items: ListItem[]
}

export function listQueryFrom(params: URLSearchParams): ListQuery | null {
  const q = {
    genres: params.getAll('genre').slice(0, MAX_PICKS),
    moods: params.getAll('mood').slice(0, MAX_PICKS),
    ask: params.get('ask')?.trim() ?? '',
  }
  return q.genres.length || q.moods.length || q.ask.length >= 3 ? q : null
}

export function listHref(q: Partial<ListQuery>): string {
  const p = new URLSearchParams()
  for (const g of q.genres ?? []) p.append('genre', g)
  for (const m of q.moods ?? []) p.append('mood', m)
  if (q.ask?.trim()) p.set('ask', q.ask.trim())
  return `/for-you/list?${p}`
}

export function useRecList(q: ListQuery | null) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['rec-list', session?.user.id, q],
    enabled: Boolean(session && q),
    staleTime: 10 * 60_000,
    retry: false,
    meta: { quiet: true },
    queryFn: async () => {
      const list = await invoke<RecList>('rec-lists', q as Record<string, unknown>)
      if (list.kind === 'ask' || list.kind === 'mix')
        void queryClient.invalidateQueries({ queryKey: ['rec-asks'] })
      return list
    },
  })
}

/** Rebuild a list now (skips the server's cache). */
export function rebuildRecList(q: ListQuery) {
  return invoke<RecList>('rec-lists', { ...q, refresh: true })
}

/** The reader's recent "describe your mood" lists, newest first. */
export function useRecentAsks() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['rec-asks', session?.user.id],
    enabled: Boolean(session),
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('rec_lists')
        .select('key,title,prompt,request,created_at')
        .eq('user_id', session!.user.id)
        .in('kind', ['ask', 'mix'])
        .order('created_at', { ascending: false })
        .limit(6)
      if (error) throw error
      return data as {
        key: string
        title: string
        prompt: string | null
        request: ListQuery | null
        created_at: string
      }[]
    },
  })
}
