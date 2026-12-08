import { ArrowLeft, Send } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { useBook, useRemoveFromShelf, useSetShelf, useShelfEntry } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { SeriesBadge } from '@/features/books/series'
import { ShelfMenu } from '@/features/books/ShelfMenu'
import { ReadDates, ReviewBox } from '@/features/books/MyReading'
import { StarRating } from '@/features/books/StarRating'
import { RecommendSheet } from '@/features/friends/RecommendSheet'
import { useBookOrigin } from '@/features/imports/api'
import { useReceivedRecs } from '@/features/friends/recs'

export function BookPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: book, isPending, error } = useBook(id)
  const { data: entry } = useShelfEntry(id)
  const setShelf = useSetShelf()
  const remove = useRemoveFromShelf()
  const { data: received = [] } = useReceivedRecs()
  const { data: origin } = useBookOrigin(id)
  const [recOpen, setRecOpen] = useState(false)
  const [sent, setSent] = useState<number | null>(null)

  if (isPending) return <p className="text-stone-500">Fetching it from the stacks…</p>
  if (error || !book) return <p>This one’s gone missing from the stacks.</p>
  // Open Library subjects include catalogue codes like "nyt:series_books=…"; show only readable ones.
  const tags = book.subjects.filter((t) => !/[:=_]/.test(t)).slice(0, 10)

  return (
    <article className="flex flex-col gap-5">
      {/* The cover, blurred and darkened, becomes the page's backdrop: each book gets its own colours. */}
      <header className="relative -mx-4 -mt-2 overflow-hidden bg-brand-800 px-4 pb-5 pt-3 text-white">
        {book.cover_url && (
          <img
            src={book.cover_url}
            alt=""
            aria-hidden
            className="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-2xl"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-stone-900/30 to-stone-900/70" aria-hidden />
        <div className="relative">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="-ml-1 flex items-center gap-1 rounded-full px-1 py-1 text-sm text-white/85 hover:text-white"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </button>
          <div className="mt-3 flex items-end gap-4">
            <BookCover book={book} className="w-28 shrink-0 shadow-lg" />
            <div className="min-w-0 pb-1">
              <SeriesBadge bookId={book.id} />
              <h1 className="text-2xl font-semibold leading-tight">{book.title}</h1>
              <p className="mt-1 text-white/85">{book.authors.join(', ')}</p>
              {book.original_title && (
                <p className="mt-1 text-sm italic text-white/70">Original title: {book.original_title}</p>
              )}
              <p className="mt-1 text-sm text-white/70">
                {[book.first_published, book.page_count && `${book.page_count} pages`]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>
          </div>
        </div>
      </header>

      {received
        .filter((r) => r.book_id === book.id)
        .map((r) => (
          <p key={r.id} className="rounded-xl bg-brand-50 p-3 text-sm">
            <span className="font-semibold">From {r.from?.display_name ?? r.from?.username}</span>
            {r.note && <span className="italic text-stone-700"> “{r.note}”</span>}
          </p>
        ))}

      {origin && (
        <p className="rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-700">
          Added from a {origin.kind === 'youtube' ? 'video' : origin.kind}
          {origin.url && (
            <>
              {', '}
              <a href={origin.url} target="_blank" rel="noreferrer" className="font-semibold underline">
                open original
              </a>
            </>
          )}
        </p>
      )}

      <ShelfMenu
        status={entry?.status ?? null}
        visibility={entry?.visibility ?? 'public'}
        onStatus={(status) => setShelf.mutate({ bookId: book.id, status })}
        onVisibility={(visibility) => setShelf.mutate({ bookId: book.id, visibility })}
        onRemove={() => remove.mutate(book.id)}
      />
      {entry && entry.status !== 'want' && (
        <StarRating
          value={entry.rating}
          onChange={(rating) => setShelf.mutate({ bookId: book.id, rating })}
        />
      )}
      {entry?.status === 'read' && <ReadDates entry={entry} />}
      {entry && entry.status !== 'want' && <ReviewBox entry={entry} />}

      <Button variant="outline" onClick={() => setRecOpen(true)}>
        <Send className="size-4" aria-hidden /> Recommend to a friend
      </Button>
      {sent !== null && (
        <p role="status" className="text-center text-sm text-green-800">
          Sent to {sent} {sent === 1 ? 'friend' : 'friends'}.
        </p>
      )}
      {recOpen && (
        <RecommendSheet
          bookId={book.id}
          title={book.title}
          onClose={(n) => {
            setRecOpen(false)
            if (n) setSent(n)
          }}
        />
      )}

      <h2 className="-mb-3 text-lg font-semibold">About this book</h2>
      {book.description ? (
        <p className="whitespace-pre-line leading-relaxed text-stone-700">{book.description}</p>
      ) : (
        <p className="text-sm text-stone-500">
          {book.details_fetched_at ? 'The back cover is blank on this one.' : 'Reading the back cover…'}
        </p>
      )}
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((s) => (
            <li key={s} className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
              {s}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
