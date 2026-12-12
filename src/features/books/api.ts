import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { requestRecsRefresh } from '@/features/recs/api'
import { supabase } from '@/lib/supabase'
import type {
  Book,
  BookSource,
  ReadPrecision,
  ShelfItem,
  ShelfStatus,
  UserBook,
  Visibility,
} from '@/types/app'

export const BOOK_COLUMNS =
  'id,ol_work_key,title,authors,description,subjects,cover_url,page_count,first_published,isbn13,details_fetched_at,popularity,original_title'

/** Instant results from our own catalogue. */
export function useLocalSearch(q: string) {
  return useQuery({
    queryKey: ['search', 'local', q],
    enabled: q.length >= 2,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase!
        .rpc('search_books', { p_query: q, p_limit: 12 })
        .select(BOOK_COLUMNS)
      if (error) throw error
      return data as Book[]
    },
  })
}

/** Every book in our catalogue by the author the query names ("Jeffrey Archer"), most-read first. */
export function useAuthorBooks(q: string) {
  return useQuery({
    queryKey: ['search', 'author', q],
    enabled: q.length >= 4,
    placeholderData: keepPreviousData,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!
        .rpc('author_books', { p_query: q, p_limit: 100 })
        .select(BOOK_COLUMNS)
      if (error) throw error
      return data as Book[]
    },
  })
}

/** Slower results from Open Library via the book-search function (cached into books). */
export function useRemoteSearch(q: string) {
  return useQuery({
    queryKey: ['search', 'remote', q],
    enabled: q.length >= 3,
    staleTime: 10 * 60_000,
    retry: 0,
    meta: { quiet: true }, // our own catalogue still shows; BookSearch notes the miss
    queryFn: async () => {
      const { data, error } = await supabase!.functions.invoke('book-search', { body: { q } })
      if (error) throw error
      if (data?.unavailable) throw new Error('Open Library unavailable')
      return (data?.books ?? []) as Book[]
    },
  })
}

/** Title without subtitle, leading article or punctuation: "The Hobbit: …" -> "hobbit". */
export function titleOnlyKey(title: string): string {
  return title
    .toLowerCase()
    .split(/[:([]| \/ /)[0]
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * Local results first, then Open Library, one row per book. Books that share a title with a
 * far more read book (film tie-ins, knock-off summaries, graphic adaptations) are left out.
 */
export function mergeResults(local: Book[] = [], remote: Book[] = [], byAuthor: Book[] = []): Book[] {
  const seen = new Set<string>()
  const all: Book[] = []
  // Best title matches first, then the rest of the named author's books, then Open Library's.
  for (const b of [...local, ...byAuthor, ...remote]) {
    if (seen.has(b.id)) continue
    seen.add(b.id)
    all.push(b)
  }
  const top = new Map<string, number>()
  for (const b of all) {
    const k = titleOnlyKey(b.title)
    top.set(k, Math.max(top.get(k) ?? 0, b.popularity ?? 0))
  }
  return all.filter((b) => {
    const best = top.get(titleOnlyKey(b.title)) ?? 0
    return (b.popularity ?? 0) >= best || (b.popularity ?? 0) >= Math.max(5, best * 0.05)
  })
}

export function useBook(id: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ['book', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase!.from('books').select(BOOK_COLUMNS).eq('id', id!).single()
      if (error) throw error
      const book = data as Book
      if (!book.details_fetched_at) {
        // Fill description/cover in the background, then refresh.
        supabase!.functions
          .invoke('book-search', { body: { bookId: id } })
          .then(({ data }) => data?.book && queryClient.setQueryData(['book', id], data.book))
      }
      return book
    },
  })
}

export function useShelf() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['shelf', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('user_books')
        .select(`*, book:books(${BOOK_COLUMNS})`)
        .eq('user_id', userId!)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return data as unknown as ShelfItem[]
    },
  })
}

export function useShelfEntry(bookId: string | undefined) {
  const shelf = useShelf()
  return { ...shelf, data: shelf.data?.find((s) => s.book_id === bookId) ?? null }
}

export type ShelfPatch = {
  bookId: string
  status?: ShelfStatus
  rating?: number | null
  source?: BookSource
  favourite?: boolean
  review?: string | null
  read_precision?: ReadPrecision | null
  started_at?: string | null
  finished_at?: string | null
  visibility?: Visibility
  review_shared?: boolean
  page_count_override?: number | null
}

export function useSetShelf() {
  const { session } = useAuth()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const key = ['shelf', userId]
  return useMutation({
    mutationFn: async ({ bookId, ...patch }: ShelfPatch) => {
      const { data: existing } = await supabase!
        .from('user_books')
        .select('status')
        .eq('user_id', userId!)
        .eq('book_id', bookId)
        .maybeSingle()
      const row = existing ? patch : { status: 'want' as ShelfStatus, source: 'self' as BookSource, ...patch }
      const q = existing
        ? supabase!.from('user_books').update(row).eq('user_id', userId!).eq('book_id', bookId)
        : supabase!
            .from('user_books')
            .upsert({ user_id: userId!, book_id: bookId, ...row }, { onConflict: 'user_id,book_id' })
      const { error } = await q
      if (error) throw error
    },
    // Optimistic: shelf and rating changes show instantly.
    onMutate: async ({ bookId, ...patch }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const prev = queryClient.getQueryData<ShelfItem[]>(key)
      if (prev) {
        const hit = prev.find((s) => s.book_id === bookId)
        queryClient.setQueryData<ShelfItem[]>(
          key,
          hit
            ? prev.map((s) =>
                s.book_id === bookId
                  ? ({
                      ...s,
                      ...patch,
                      // Reading a finished book again starts a fresh bookmark (the database does the same).
                      ...(s.status === 'read' && patch.status === 'reading' ? { current_page: null } : {}),
                    } as ShelfItem)
                  : s,
              )
            : prev,
        )
      }
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && queryClient.setQueryData(key, ctx.prev),
    // Ratings and shelf moves are explicit choices: rebuild now so For you reflects them.
    onSuccess: (_d, patch) =>
      void requestRecsRefresh(patch.rating !== undefined || patch.status !== undefined),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key })
      // Read dates count toward the streak.
      void queryClient.invalidateQueries({ queryKey: ['streak'] })
      void queryClient.invalidateQueries({ queryKey: ['read-throughs'] })
      void queryClient.invalidateQueries({ queryKey: ['book-stats'] })
    },
  })
}

export function useRemoveFromShelf() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (bookId: string) => {
      const { error } = await supabase!
        .from('user_books')
        .delete()
        .eq('user_id', session!.user.id)
        .eq('book_id', bookId)
      if (error) throw error
    },
    onSuccess: () => void requestRecsRefresh(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['shelf', session?.user.id] })
      void queryClient.invalidateQueries({ queryKey: ['streak'] })
    },
  })
}

export function countByStatus(items: Pick<UserBook, 'status'>[]): Record<ShelfStatus, number> {
  const counts: Record<ShelfStatus, number> = { want: 0, reading: 0, read: 0, paused: 0, dnf: 0 }
  for (const i of items) counts[i.status]++
  return counts
}
