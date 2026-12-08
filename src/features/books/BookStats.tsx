import { useQuery } from '@tanstack/react-query'
import { Bookmark, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase'

type Stats = { saves: number; reading: number; finished: number; ratings: number; avg_rating: number | null }

/** Average stars and how many readers saved it, from Social Book readers. Hidden until there is something to show. */
export function BookStats({ bookId }: { bookId: string }) {
  const { data } = useQuery({
    queryKey: ['book-stats', bookId],
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('book_stats', { p_book: bookId })
      if (error) throw error
      return (data as Stats[])[0] ?? null
    },
  })
  if (!data || data.saves === 0) return null
  return (
    <p
      className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/85"
      data-testid="book-stats"
    >
      {data.avg_rating !== null && data.ratings > 0 && (
        <span
          className="flex items-center gap-1"
          aria-label={`Average rating ${data.avg_rating} from ${data.ratings} ${data.ratings === 1 ? 'reader' : 'readers'}`}
        >
          <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />
          <span className="font-bold text-white">{Number(data.avg_rating).toFixed(1)}</span>
          <span>
            from {data.ratings} {data.ratings === 1 ? 'rating' : 'ratings'}
          </span>
        </span>
      )}
      <span className="flex items-center gap-1">
        <Bookmark className="size-4" aria-hidden />
        Saved by {data.saves} {data.saves === 1 ? 'reader' : 'readers'}
      </span>
      {data.reading > 0 && <span>{data.reading} reading now</span>}
    </p>
  )
}
