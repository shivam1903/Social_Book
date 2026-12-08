import { Link } from 'react-router'
import { BookCover } from '@/features/books/BookCover'
import type { BookList } from './api'

/** A list as a small fanned stack of its first covers, its name and how many books it holds. */
export function ListCard({ list }: { list: BookList }) {
  return (
    <li>
      <Link
        to={`/lists/${list.id}`}
        className="flex h-full items-center gap-4 rounded-[var(--radius-card)] border border-stone-200 bg-surface p-3 hover:bg-stone-50"
      >
        <span className="relative h-20 w-24 shrink-0" aria-hidden>
          {list.covers.length === 0 ? (
            <span className="absolute left-4 top-1 h-[4.5rem] w-12 -rotate-6 rounded-md border-2 border-dashed border-stone-300" />
          ) : (
            list.covers.slice(0, 3).map((b, i) => (
              <span
                key={b.id}
                className="absolute top-1 w-12"
                style={{ left: `${i * 1.25}rem`, zIndex: 3 - i, rotate: `${(i - 1) * 6}deg` }}
              >
                <BookCover book={b} tilt={false} className="w-full shadow-md" />
              </span>
            ))
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-book block truncate font-bold">{list.name}</span>
          {list.description && (
            <span className="block truncate text-sm text-stone-500">{list.description}</span>
          )}
          <span className="mt-0.5 block text-xs text-stone-500">
            {list.count} {list.count === 1 ? 'book' : 'books'}
            {list.visibility !== 'public' && (list.visibility === 'private' ? ', only you' : ', followers')}
          </span>
        </span>
      </Link>
    </li>
  )
}
