import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { Book, Visibility } from '@/types/app'

export type ListBook = Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'>

export type BookList = {
  id: string
  user_id: string
  name: string
  description: string | null
  visibility: Visibility
  updated_at: string
  count: number
  covers: ListBook[]
}

export type BookListDetail = Omit<BookList, 'covers' | 'count'> & {
  owner: { username: string; display_name: string | null }
  items: { book: ListBook; position: number; added_at: string }[]
}

type Row = Omit<BookList, 'count' | 'covers'> & {
  item_count: { count: number }[]
  items: { position: number; book: ListBook | null }[]
}

const SUMMARY =
  'id,user_id,name,description,visibility,updated_at,item_count:book_list_items(count),items:book_list_items(position,book:books(id,title,authors,cover_url))'

function summarise(r: Row): BookList {
  return {
    id: r.id,
    user_id: r.user_id,
    name: r.name,
    description: r.description,
    visibility: r.visibility,
    updated_at: r.updated_at,
    count: r.item_count[0]?.count ?? 0,
    covers: [...r.items]
      .sort((a, b) => a.position - b.position)
      .flatMap((i) => (i.book ? [i.book] : []))
      .slice(0, 4),
  }
}

/** Someone's lists (yours when no id is given), most recently changed first. */
export function useLists(userId?: string) {
  const { session } = useAuth()
  const uid = userId ?? session?.user.id
  return useQuery({
    queryKey: ['book-lists', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('book_lists')
        .select(SUMMARY)
        .eq('user_id', uid!)
        .order('updated_at', { ascending: false })
        .limit(4, { referencedTable: 'items' })
        .limit(100)
      if (error) throw error
      return (data as unknown as Row[]).map(summarise)
    },
  })
}

export function useList(id: string | undefined) {
  return useQuery({
    queryKey: ['book-list', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('book_lists')
        .select(
          'id,user_id,name,description,visibility,updated_at,owner:profiles(username,display_name),items:book_list_items(position,added_at,book:books(id,title,authors,cover_url))',
        )
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      const d = data as unknown as BookListDetail
      return {
        ...d,
        items: d.items
          .filter((i) => i.book)
          .sort((a, b) => a.position - b.position || a.added_at.localeCompare(b.added_at)),
      }
    },
  })
}

/** Which of your lists already hold this book. */
export function useListsWithBook(bookId: string) {
  const { session } = useAuth()
  const uid = session?.user.id
  return useQuery({
    queryKey: ['book-lists-with', uid, bookId],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('book_list_items')
        .select('list_id, list:book_lists!inner(user_id)')
        .eq('book_id', bookId)
        .eq('list.user_id', uid!)
      if (error) throw error
      return new Set((data as { list_id: string }[]).map((r) => r.list_id))
    },
  })
}

function useInvalidate() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['book-lists'] })
    void queryClient.invalidateQueries({ queryKey: ['book-list'] })
    void queryClient.invalidateQueries({ queryKey: ['book-lists-with'] })
  }
}

export function useCreateList() {
  const { session } = useAuth()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { name: string; description?: string | null; bookId?: string }) => {
      const { data, error } = await supabase!
        .from('book_lists')
        .insert({
          user_id: session!.user.id,
          name: input.name.trim(),
          description: input.description ?? null,
        })
        .select('id')
        .single()
      if (error) throw error
      if (input.bookId) {
        const add = await supabase!
          .from('book_list_items')
          .insert({ list_id: data.id, book_id: input.bookId })
        if (add.error) throw add.error
      }
      return data.id as string
    },
    onSettled: invalidate,
  })
}

export function useUpdateList() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: {
      id: string
      name?: string
      description?: string | null
      visibility?: Visibility
    }) => {
      const { error } = await supabase!
        .from('book_lists')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSettled: invalidate,
  })
}

export function useDeleteList() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.from('book_lists').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: invalidate,
  })
}

/** Puts a book on a list (at the end) or takes it off. */
export function useToggleListBook() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ listId, bookId, on }: { listId: string; bookId: string; on: boolean }) => {
      if (!on) {
        const { error } = await supabase!
          .from('book_list_items')
          .delete()
          .eq('list_id', listId)
          .eq('book_id', bookId)
        if (error) throw error
        return
      }
      const { data: last } = await supabase!
        .from('book_list_items')
        .select('position')
        .eq('list_id', listId)
        .order('position', { ascending: false })
        .limit(1)
        .maybeSingle()
      const { error } = await supabase!
        .from('book_list_items')
        .insert({ list_id: listId, book_id: bookId, position: (last?.position ?? -1) + 1 })
      if (error) throw error
    },
    onSettled: invalidate,
  })
}

/** Swaps a book with its neighbour to move it up or down. */
export function useMoveListBook() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ listId, order }: { listId: string; order: string[] }) => {
      // Small lists: rewrite every position in the new order.
      const results = await Promise.all(
        order.map((bookId, position) =>
          supabase!.from('book_list_items').update({ position }).eq('list_id', listId).eq('book_id', bookId),
        ),
      )
      const failed = results.find((r) => r.error)
      if (failed?.error) throw failed.error
    },
    onSettled: invalidate,
  })
}
