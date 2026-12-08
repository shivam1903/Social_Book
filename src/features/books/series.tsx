import { useQuery } from '@tanstack/react-query'
import { Library } from 'lucide-react'
import { Link } from 'react-router'
import { supabase } from '@/lib/supabase'
import type { Book } from '@/types/app'

export type BookSeries = {
  series_id: string
  series_name: string
  series_position: number | null
  total: number
  next_book_id: string | null
  verified: boolean
}

export type SeriesEntry = {
  series_name: string
  verified: boolean
  status: string
  book_position: number | null
  position_label: string | null
  book: Pick<Book, 'id' | 'title' | 'authors' | 'cover_url' | 'first_published'>
}

export type NextInSeries = {
  series_id: string
  series_name: string
  series_position: number
  total: number
  after_title: string
  book: Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'>
}

/** "2", "2.5"; null when unknown. */
export function positionText(p: number | string | null | undefined): string | null {
  if (p === null || p === undefined) return null
  const n = Number(p)
  return Number.isFinite(n) ? String(Number(n.toFixed(2))) : null
}

/** The series a book belongs to, checked ones first. */
export function useBookSeries(bookId: string | undefined) {
  return useQuery({
    queryKey: ['book-series', bookId],
    enabled: Boolean(bookId),
    staleTime: 3600_000,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('book_series_of', { p_book: bookId })
      if (error) throw error
      return data as BookSeries[]
    },
  })
}

export function useSeriesDetail(seriesId: string | undefined) {
  return useQuery({
    queryKey: ['series', seriesId],
    enabled: Boolean(seriesId),
    staleTime: 3600_000,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('series_detail', { p_series: seriesId })
      if (error) throw error
      return data as SeriesEntry[]
    },
  })
}

export function useNextInSeries() {
  return useQuery({
    queryKey: ['next-in-series'],
    staleTime: 10 * 60_000,
    meta: { quiet: true },
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('next_in_series', { p_limit: 10 })
      if (error) throw error
      return data as NextInSeries[]
    },
  })
}

/** "#2 of 6 in Robert Langdon", linking to the series. */
export function SeriesBadge({ bookId, className }: { bookId: string; className?: string }) {
  const { data = [] } = useBookSeries(bookId)
  const s =
    data.find((x) => x.verified && x.series_position !== null) ?? data.find((x) => x.series_position !== null)
  if (!s) return null
  const pos = positionText(s.series_position)
  return (
    <Link
      to={`/series/${s.series_id}`}
      data-testid="series-badge"
      className={
        className ??
        'mb-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white ring-1 ring-white/30'
      }
    >
      <Library className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        #{pos}
        {s.total > 1 && ` of ${s.total}`} in {s.series_name}
      </span>
    </Link>
  )
}
