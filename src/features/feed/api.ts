import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { Comment, FeedPost, PublicProfile } from '@/types/app'

export const PAGE_SIZE = 20

export function useFeed(authorId?: string) {
  const { session } = useAuth()
  return useInfiniteQuery({
    queryKey: ['feed', session?.user.id, authorId ?? 'home'],
    enabled: Boolean(session),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase!.rpc('feed_for', {
        p_before: pageParam ?? new Date().toISOString(),
        p_limit: PAGE_SIZE,
        p_author: authorId ?? null,
      })
      if (error) throw error
      return data as FeedPost[]
    },
    getNextPageParam: (last) => (last.length === PAGE_SIZE ? last[last.length - 1].created_at : undefined),
  })
}

/** Kudos toggle with an optimistic update across every cached feed. */
export function useToggleKudos() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const patch = (postId: string, on: boolean) =>
    queryClient.setQueriesData<InfiniteData<FeedPost[]>>({ queryKey: ['feed'] }, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) =>
              page.map((p) =>
                p.id === postId && p.i_kudoed !== on
                  ? { ...p, i_kudoed: on, kudos_count: p.kudos_count + (on ? 1 : -1) }
                  : p,
              ),
            ),
          }
        : data,
    )
  return useMutation({
    mutationFn: async ({ postId, on }: { postId: string; on: boolean }) => {
      const uid = session!.user.id
      const { error } = on
        ? await supabase!.from('kudos').insert({ post_id: postId, user_id: uid })
        : await supabase!.from('kudos').delete().eq('post_id', postId).eq('user_id', uid)
      if (error) throw error
    },
    onMutate: async ({ postId, on }) => {
      await queryClient.cancelQueries({ queryKey: ['feed'] })
      patch(postId, on)
    },
    onError: (_e, { postId, on }) => patch(postId, !on),
  })
}

export function useComments(postId: string | null) {
  return useQuery({
    queryKey: ['comments', postId],
    enabled: Boolean(postId),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('comments')
        .select('*')
        .eq('post_id', postId!)
        .order('created_at')
      if (error) throw error
      const ids = [...new Set(data.map((c) => c.user_id))]
      const { data: people } = ids.length
        ? await supabase!.from('public_profiles').select('id,username,display_name').in('id', ids)
        : { data: [] }
      const byId = new Map((people ?? []).map((p) => [p.id, p]))
      return (data as Comment[]).map((c) => ({ ...c, author: byId.get(c.user_id) }))
    },
  })
}

export function useAddComment(postId: string) {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase!
        .from('comments')
        .insert({ post_id: postId, user_id: session!.user.id, body })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', postId] })
      queryClient.setQueriesData<InfiniteData<FeedPost[]>>({ queryKey: ['feed'] }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((pg) =>
                pg.map((p) => (p.id === postId ? { ...p, comment_count: p.comment_count + 1 } : p)),
              ),
            }
          : data,
      )
    },
  })
}

/** Signed URL for a quote photo (owner or followers only, via storage RLS). */
export function useQuoteImage(path: string | null | undefined) {
  return useQuery({
    queryKey: ['quote-img', path],
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase!.storage.from('quotes').createSignedUrl(path!, 3600)
      if (error) throw error
      return data.signedUrl
    },
  })
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.round(h / 24)
  if (d < 7) return `${d}d`
  return new Date(iso).toLocaleDateString()
}

export type { PublicProfile }

/** Deletes one of your own posts (the goal-reached banner, for now). */
export function useDeletePost() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (postId: string) => {
      const { error } = await supabase!.from('posts').delete().eq('id', postId)
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['feed'] }),
  })
}
