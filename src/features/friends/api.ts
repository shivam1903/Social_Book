import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { PublicProfile } from '@/types/app'

const PROFILE_COLS =
  'id,username,display_name,avatar_url,streak_days,best_streak,bio,x_handle,instagram_handle,linkedin_handle'

export function usePeopleSearch(q: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['people', q],
    enabled: q.length >= 2,
    queryFn: async () => {
      const safe = q.replace(/[%,()*]/g, '') // keep _ : usernames use it (it is a 1-char wildcard, still matches)
      const { data, error } = await supabase!
        .from('public_profiles')
        .select(PROFILE_COLS)
        .or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`)
        .neq('id', session!.user.id)
        .limit(20)
      if (error) throw error
      return data as PublicProfile[]
    },
  })
}

export function useProfileByUsername(username: string | undefined) {
  return useQuery({
    queryKey: ['public-profile', username],
    enabled: Boolean(username),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('public_profiles')
        .select(`${PROFILE_COLS},bio,x_handle,instagram_handle,linkedin_handle`)
        .eq('username', username!)
        .maybeSingle()
      if (error) throw error
      return data as PublicProfile | null
    },
  })
}

export type ProfileStats = {
  books_this_year: number
  pages_this_month: number
  current_streak: number
  followers: number
  following: number
}

export function useProfileStats(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile-stats', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('profile_stats', { p_user: userId })
      if (error) throw error
      return (data as ProfileStats[])[0]
    },
  })
}

/** Ids of people I follow and people who follow me. */
export function useMyFollows() {
  const { session } = useAuth()
  const uid = session?.user.id
  return useQuery({
    queryKey: ['follows', uid],
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('follows')
        .select('follower_id,followee_id')
        .or(`follower_id.eq.${uid},followee_id.eq.${uid}`)
      if (error) throw error
      return {
        following: new Set(data.filter((f) => f.follower_id === uid).map((f) => f.followee_id)),
        followers: new Set(data.filter((f) => f.followee_id === uid).map((f) => f.follower_id)),
      }
    },
  })
}

export function useToggleFollow() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, follow }: { userId: string; follow: boolean }) => {
      const me = session!.user.id
      const { error } = follow
        ? await supabase!.from('follows').insert({ follower_id: me, followee_id: userId })
        : await supabase!.from('follows').delete().eq('follower_id', me).eq('followee_id', userId)
      if (error) throw error
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['follows'] })
      queryClient.invalidateQueries({ queryKey: ['feed'] })
      queryClient.invalidateQueries({ queryKey: ['profile-stats'] })
      queryClient.invalidateQueries({ queryKey: ['follow-list'] })
      queryClient.invalidateQueries({ queryKey: ['friend-shelf'] })
    },
  })
}

export type FollowKind = 'followers' | 'following'
export type FollowPerson = Pick<PublicProfile, 'id' | 'username' | 'display_name' | 'avatar_url'> & {
  followed_at?: string
}

/** Who follows a reader, or whom they follow, newest first. */
export function useFollowList(userId: string | undefined, kind: FollowKind) {
  return useQuery({
    queryKey: ['follow-list', userId, kind],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('follow_list', { p_user: userId, p_kind: kind })
      if (error) throw error
      return data as FollowPerson[]
    },
  })
}

export type FriendShelfItem = {
  book_id: string
  status: 'want' | 'reading' | 'read'
  rating: number | null
  favourite: boolean
  read_precision: string | null
  started_at: string | null
  finished_at: string | null
  updated_at: string
  book: {
    id: string
    title: string
    authors: string[]
    cover_url: string | null
    /** Their edition's page count when they set one, else the catalogue's. */
    page_count?: number | null
  }
  /** Their bookmark, for books you can see on their shelves. */
  current_page?: number | null
}

/** A friend's shelves (only if you follow them), most recently changed first. */
export function useFriendShelf(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['friend-shelf', userId],
    enabled: Boolean(userId) && enabled,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('friend_shelf', { p_user: userId })
      if (error) throw error
      return data as FriendShelfItem[]
    },
  })
}
