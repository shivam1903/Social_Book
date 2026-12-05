import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { invoke } from '@/lib/invoke'
import { queryClient } from '@/lib/queryClient'
import { supabase } from '@/lib/supabase'
import type { Book } from '@/types/app'

/** One list request: a preset genre, a preset mood, or the reader's own words. */
export type ListQuery = { genre: string } | { mood: string } | { ask: string }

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
  kind: 'genre' | 'mood' | 'ask'
  title: string
  prompt: string | null
  curated: boolean
  created_at: string
  items: ListItem[]
}

export function listQueryFrom(params: URLSearchParams): ListQuery | null {
  const genre = params.get('genre')
  const mood = params.get('mood')
  const ask = params.get('ask')?.trim()
  if (genre) return { genre }
  if (mood) return { mood }
  if (ask && ask.length >= 3) return { ask }
  return null
}

export function listHref(q: ListQuery): string {
  const [k, v] = Object.entries(q)[0]
  return `/for-you/list?${new URLSearchParams({ [k]: v })}`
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
      if (list.kind === 'ask') void queryClient.invalidateQueries({ queryKey: ['rec-asks'] })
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
        .select('key,title,prompt,created_at')
        .eq('user_id', session!.user.id)
        .eq('kind', 'ask')
        .order('created_at', { ascending: false })
        .limit(6)
      if (error) throw error
      return data as { key: string; title: string; prompt: string; created_at: string }[]
    },
  })
}
