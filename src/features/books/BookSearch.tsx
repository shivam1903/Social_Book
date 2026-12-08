import { Loader2, Search } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import type { Book } from '@/types/app'
import { mergeResults, useAuthorBooks, useLocalSearch, useRemoteSearch } from './api'
import { BookCover } from './BookCover'
import { copy } from '@/copy'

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
  suggestions = [],
  suggestionsLabel = 'Suggestions',
  pushDown,
}: {
  renderAction?: (book: Book) => ReactNode
  onOpen?: (book: Book) => void
  autoFocus?: boolean
  initialQuery?: string
  /** Searches to offer before anything is typed, e.g. authors you read. */
  suggestions?: string[]
  suggestionsLabel?: string
  /** Books to list after the rest (keeping their order), e.g. ones already on Read. */
  pushDown?: (book: Book) => boolean
}) {
  const [text, setText] = useState(initialQuery)
  const q = useDebounced(text.trim(), 350)
  const local = useLocalSearch(q)
  const remote = useRemoteSearch(q)
  const byAuthor = useAuthorBooks(q)
  const merged = q.length >= 2 ? mergeResults(local.data, remote.data, byAuthor.data) : []
  const books = pushDown
    ? [...merged.filter((b) => !pushDown(b)), ...merged.filter((b) => pushDown(b))]
    : merged

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="absolute left-3 top-3 size-5 text-stone-400" aria-hidden />
        <Input
          type="search"
          aria-label="Search books"
          placeholder={copy.hints.bookSearch}
          className="pl-10"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {!text.trim() && suggestions.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{suggestionsLabel}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label={suggestionsLabel}>
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => setText(s)}
                  className="rounded-full border border-stone-300 bg-surface px-3 py-1 text-sm text-stone-700 hover:border-brand-500"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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
