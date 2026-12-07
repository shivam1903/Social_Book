import { Loader2, Search } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import type { Book } from '@/types/app'
import { mergeResults, useAuthorBooks, useLocalSearch, useRemoteSearch } from './api'
import { BookCover } from './BookCover'

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Search box with merged local + Open Library results. `renderAction` adds a button per row. */
export function BookSearch({
  renderAction,
  onOpen,
  autoFocus,
  initialQuery = '',
}: {
  renderAction?: (book: Book) => ReactNode
  onOpen?: (book: Book) => void
  autoFocus?: boolean
  initialQuery?: string
}) {
  const [text, setText] = useState(initialQuery)
  const q = useDebounced(text.trim(), 350)
  const local = useLocalSearch(q)
  const remote = useRemoteSearch(q)
  const byAuthor = useAuthorBooks(q)
  const books = q.length >= 2 ? mergeResults(local.data, remote.data, byAuthor.data) : []

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="absolute left-3 top-3 size-5 text-stone-400" aria-hidden />
        <Input
          type="search"
          aria-label="Search books"
          placeholder="Search by title or author"
          className="pl-10"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <ul className="flex flex-col divide-y divide-stone-200">
        {books.map((b) => (
          <li key={b.id} className="flex items-center gap-3 py-2">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              onClick={() => onOpen?.(b)}
            >
              <BookCover book={b} className="w-12 shrink-0" />
              <span className="block min-w-0">
                <span className="font-book line-clamp-2 font-semibold leading-snug">{b.title}</span>
                <span className="block truncate text-sm text-stone-500">
                  {b.authors.join(', ')}
                  {b.first_published ? `, ${b.first_published}` : ''}
                </span>
              </span>
            </button>
            {renderAction?.(b)}
          </li>
        ))}
      </ul>
      {remote.isFetching && (
        <p className="flex items-center gap-2 text-xs text-stone-500">
          <Loader2 className="size-3 animate-spin" aria-hidden /> Looking further in Open Library…
        </p>
      )}
      {!remote.isFetching && remote.isError && (
        <p className="text-xs text-stone-500">
          Open Library isn’t answering right now, so these are from our own catalogue. Try again in a minute
          for more.
        </p>
      )}
      {q.length >= 2 && !books.length && !local.isFetching && !remote.isFetching && (
        <p className="text-center text-sm text-stone-500">No books found for “{q}”.</p>
      )}
    </div>
  )
}
