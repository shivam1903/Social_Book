import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMyFollows } from '@/features/friends/api'
import { supabase } from '@/lib/supabase'
import type { Book, PublicProfile } from '@/types/app'

export type PopularBook = Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'> & { readers: number }

/** Books most shelved on Social Book in the last 30 days (counts only). */
export function usePopularHere() {
  return useQuery({
    queryKey: ['discover', 'popular-here'],
    staleTime: 5 * 60_000,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('popular_books', { p_days: 30, p_limit: 12 })
      if (error) throw error
      return data as PopularBook[]
    },
  })
}

/** Open Library trending this week and popular new releases (cached server-side). */
export function useOutsideLists() {
  return useQuery({
    queryKey: ['discover', 'outside'],
    staleTime: 60 * 60_000,
    retry: 0,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!.functions.invoke('discover', { body: {} })
      if (error) throw error
      return data as { trending: Book[]; fresh: Book[] }
    },
  })
}

/** A few active readers the user doesn't follow yet. */
export function useSuggestedReaders() {
  const { session } = useAuth()
  const uid = session?.user.id
  const follows = useMyFollows()
  return useQuery({
    // Not keyed on who you follow: a reader you just followed stays in the list (as Following).
    queryKey: ['discover', 'readers', uid],
    enabled: Boolean(uid) && Boolean(follows.data),
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('public_profiles')
        .select(
          'id,username,display_name,avatar_url,streak_days,best_streak,bio,x_handle,instagram_handle,linkedin_handle',
        )
        .neq('id', uid!)
        .order('last_log_date', { ascending: false, nullsFirst: false })
        .limit(40)
      if (error) throw error
      return (data as PublicProfile[]).filter((p) => !follows.data!.following.has(p.id)).slice(0, 12)
    },
  })
}
