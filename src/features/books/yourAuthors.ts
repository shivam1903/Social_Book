import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { ShelfItem } from '@/types/app'

/**
 * Authors you read most (Read and Reading shelves), ties broken by the most recent. Each
 * author's first credit, cleaned of roles like "(Author)".
 */
export function topAuthors(shelf: Pick<ShelfItem, 'status' | 'updated_at' | 'book'>[], limit = 6): string[] {
  const stats = new Map<string, { name: string; count: number; last: string }>()
  for (const s of shelf) {
    if (s.status === 'want') continue
    const name = s.book?.authors?.[0]?.replace(/\s*[([].*$/, '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    const cur = stats.get(key) ?? { name, count: 0, last: '' }
    cur.count++
    if (s.updated_at > cur.last) cur.last = s.updated_at
    stats.set(key, cur)
  }
  return [...stats.values()]
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map((a) => a.name)
}

export type SeriesSuggestion = { name: string; author: string | null; total: number; read: number }

/**
 * Series by authors you read, from series other readers have already looked up (public data),
 * with how many of their books you have on Read. Unfinished series first.
 */
export function useSeriesByAuthors(authors: string[], readIds: Set<string>): SeriesSuggestion[] {
  const { data = [] } = useQuery({
    queryKey: ['series-by-authors', authors.join('|')],
    enabled: authors.length > 0,
    staleTime: 10 * 60_000,
    meta: { quiet: true },
    queryFn: async () => {
      const surnames = authors
        .map((a) =>
          a
            .split(/\s+/)
            .pop()!
            .replace(/[%,()*.]/g, ''),
        )
        .filter((s) => s.length >= 3)
      if (!surnames.length) return []
      const { data, error } = await supabase!
        .from('series_cache')
        .select('name,author,books')
        .or(surnames.map((s) => `author.ilike.%${s}%`).join(','))
        .limit(40)
      if (error) throw error
      return data as { name: string; author: string | null; books: { book_id: string | null }[] }[]
    },
  })
  const seen = new Set<string>()
  return data
    .filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)))
    .map((s) => ({
      name: s.name,
      author: s.author,
      total: s.books.length,
      read: s.books.filter((b) => b.book_id && readIds.has(b.book_id)).length,
    }))
    .sort((a, b) => Number(a.read >= a.total) - Number(b.read >= b.total) || b.read - a.read)
}
