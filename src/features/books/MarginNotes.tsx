import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { dayLabel } from '@/features/logs/heatmapData'
import { supabase } from '@/lib/supabase'

type Note = {
  id: string
  log_date: string
  pages: number | null
  minutes: number | null
  end_page: number | null
}

/** Your reading sessions for this book, as little dated cards. */
export function MarginNotes({ bookId }: { bookId: string }) {
  const { session } = useAuth()
  const { data = [] } = useQuery({
    queryKey: ['logs', session?.user.id, 'book', bookId],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('reading_logs')
        .select('id,log_date,pages,minutes,end_page')
        .eq('user_id', session!.user.id)
        .eq('book_id', bookId)
        .order('log_date', { ascending: false })
        .limit(12)
      if (error) throw error
      return data as Note[]
    },
  })
  if (!data.length) return null
  return (
    <section aria-labelledby="margin-notes" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 id="margin-notes" className="text-lg font-extrabold">
          {copy.book.marginNotes}
        </h2>
        <span className="text-sm text-stone-500">
          {data.length} {data.length === 1 ? 'session' : 'sessions'}
        </span>
      </div>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {data.map((n) => (
          <li key={n.id}>
            <Link
              to={`/profile/logs?edit=${n.id}`}
              className="flex min-w-24 flex-col rounded-2xl border border-stone-200 bg-surface px-3 py-2"
            >
              <span className="text-xs text-stone-500">{dayLabel(n.log_date)}</span>
              <span className="font-bold">
                {n.pages ? `${n.pages} pages` : n.minutes ? `${n.minutes} min` : 'Read'}
              </span>
              {n.end_page ? <span className="text-xs text-stone-500">to page {n.end_page}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
