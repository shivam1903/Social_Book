import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { FriendRec, PublicProfile } from '@/types/app'
import { useUpdateProfile } from '@/features/profile/api'
import { useFollowList, useMyFollows } from './api'

const REC_BOOK = 'book:books(id,title,authors,cover_url)'

async function attachPeople(recs: FriendRec[]): Promise<FriendRec[]> {
  const ids = [...new Set(recs.flatMap((r) => [r.from_user, r.to_user]))]
  if (!ids.length) return recs
  const { data } = await supabase!.from('public_profiles').select('id,username,display_name').in('id', ids)
  const byId = new Map((data ?? []).map((p) => [p.id, p]))
  return recs.map((r) => ({ ...r, from: byId.get(r.from_user), to: byId.get(r.to_user) }))
}

/** Mutual followers: the only people you can recommend to. */
export function useMutualFriends() {
  const { data: follows } = useMyFollows()
  const ids = follows ? [...follows.following].filter((id) => follows.followers.has(id)) : []
  return useQuery({
    queryKey: ['mutuals', ids.sort().join(',')],
    enabled: Boolean(follows),
    queryFn: async () => {
      if (!ids.length) return [] as PublicProfile[]
      const { data, error } = await supabase!
        .from('public_profiles')
        .select('id,username,display_name,avatar_url,streak_days,best_streak')
        .in('id', ids)
      if (error) throw error
      return data as PublicProfile[]
    },
  })
}

export function useReceivedRecs() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['recs', 'received', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('friend_recs')
        .select(`*, ${REC_BOOK}`)
        .eq('to_user', session!.user.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return attachPeople(data as FriendRec[])
    },
  })
}

export function useSentRecs() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['recs', 'sent', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('friend_recs')
        .select(`*, ${REC_BOOK}`)
        .eq('from_user', session!.user.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return attachPeople(data as FriendRec[])
    },
  })
}

/** People who followed you, newest first, each marked new if it came after you last looked. */
export function useNewFollowers() {
  const { session, profile } = useAuth()
  const list = useFollowList(session?.user.id, 'followers')
  const seen = profile?.follows_seen_at ?? null
  return {
    ...list,
    data: (list.data ?? []).map((f) => ({ ...f, unread: !seen || (f.followed_at ?? '') > seen })),
  }
}

export type ProgressNote = {
  id: string
  kind: 'half' | 'finished'
  created_at: string
  author: Pick<PublicProfile, 'id' | 'username' | 'display_name' | 'avatar_url'>
  book: { id: string; title: string; authors: string[]; cover_url: string | null }
  unread: boolean
}

/** People you follow crossing halfway through a book, or finishing it. */
export function useProgressNotes() {
  const { session, profile } = useAuth()
  const seen = profile?.follows_seen_at ?? null
  const q = useQuery({
    queryKey: ['progress-notes', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('progress_notifications', { p_limit: 30 })
      if (error) throw error
      return data as Omit<ProgressNote, 'unread'>[]
    },
  })
  return {
    ...q,
    data: (q.data ?? []).map((n) => ({ ...n, unread: !seen || n.created_at > seen })),
  }
}

/** The bell's count: unseen book recommendations, new followers and friends' reading milestones. */
export function useUnreadRecCount() {
  const { data = [] } = useReceivedRecs()
  const { data: followers } = useNewFollowers()
  const { data: notes } = useProgressNotes()
  return (
    data.filter((r) => !r.seen_at).length +
    followers.filter((f) => f.unread).length +
    notes.filter((n) => n.unread).length
  )
}

export function useMarkRecsSeen() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const updateProfile = useUpdateProfile(session?.user.id)
  return useMutation({
    mutationFn: async () => {
      await updateProfile.mutateAsync({ follows_seen_at: new Date().toISOString() })
      const { error } = await supabase!
        .from('friend_recs')
        .update({ seen_at: new Date().toISOString() })
        .eq('to_user', session!.user.id)
        .is('seen_at', null)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recs', 'received'] }),
  })
}

export function useSendRecs() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      bookId,
      to,
      note,
      share,
    }: {
      bookId: string
      to: string[]
      note: string
      share: boolean
    }) => {
      const me = session!.user.id
      const rows = to.map((t) => ({ from_user: me, to_user: t, book_id: bookId, note: note.trim() || null }))
      const { error } = await supabase!
        .from('friend_recs')
        .upsert(rows, { onConflict: 'from_user,to_user,book_id', ignoreDuplicates: true })
      if (error) throw error
      if (share) {
        const post = await supabase!
          .from('posts')
          .insert({ user_id: me, kind: 'recommended', book_id: bookId, caption: note.trim() || null })
        if (post.error) throw post.error
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recs'] })
      queryClient.invalidateQueries({ queryKey: ['feed'] })
    },
  })
}

export const REC_STATUS_LABEL: Record<FriendRec['status'], string> = {
  added: 'On their list',
  reading: 'Reading now',
  read: 'Finished',
  paused: 'Paused it',
  dnf: 'Didn’t finish',
  dismissed: 'Passed',
}
