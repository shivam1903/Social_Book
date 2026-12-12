import { ArrowLeft, BookOpenCheck, Send } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useBook, useRemoveFromShelf, useSetShelf, useShelfEntry } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { SeriesBadge } from '@/features/books/series'
import { ShelfMenu } from '@/features/books/ShelfMenu'
import { ReadDates, ReviewBox } from '@/features/books/MyReading'
import { StarRating } from '@/features/books/StarRating'
import { RecommendSheet } from '@/features/friends/RecommendSheet'
import { useBookOrigin } from '@/features/imports/api'
import { useReceivedRecs } from '@/features/friends/recs'
import { copy } from '@/copy'
import { MarginNotes } from '@/features/books/MarginNotes'
import { ReadThroughs } from '@/features/books/ReadThroughs'
import { BookProgress } from '@/features/logs/BookProgress'
import { BookmarkFixer } from '@/features/logs/BookmarkFixer'
import { EditPages } from '@/features/logs/EditPages'
import { FinishEta } from '@/features/logs/FinishEta'
import { editionPages } from '@/features/logs/bookmark'
import { cleanDescription } from '@/features/books/description'
import { useRecs } from '@/features/recs/api'
import { ListPicker } from '@/features/lists/ListPicker'
import { BookTags } from '@/features/books/BookTags'
import { BookReviews } from '@/features/books/BookReviews'
import { BookStats } from '@/features/books/BookStats'

export function BookPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: book, isPending, error } = useBook(id)
  const { data: entry } = useShelfEntry(id)
  const setShelf = useSetShelf()
  const remove = useRemoveFromShelf()
  const { data: received = [] } = useReceivedRecs()
  const { data: origin } = useBookOrigin(id)
  const { data: recs = [] } = useRecs()
  const rec = recs.find((r) => r.book_id === id && r.reason)
  const [recOpen, setRecOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [sent, setSent] = useState<number | null>(null)

  if (isPending) return <p className="text-stone-500">{copy.loading.book}</p>
  if (error || !book) return <p>{copy.empty.book}</p>
  // Open Library subjects include catalogue codes like "nyt:series_books=…"; show only readable ones.
  const tags = book.subjects.filter((t) => !/[:=_]/.test(t)).slice(0, 10)

  return (
    <article className="flex flex-col gap-5">
      {/* The cover, blurred and darkened, becomes the page's backdrop: each book gets its own colours. */}
      <header className="relative -mx-4 -mt-2 overflow-hidden bg-header px-4 pb-5 pt-3 text-white mid:mx-0 mid:mt-0 mid:rounded-[var(--radius-card)] mid:px-6 mid:pb-7 mid:pt-4">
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
            <BookCover book={book} className="w-28 shrink-0 shadow-lg mid:w-44" />
            <div className="min-w-0 pb-1">
              <SeriesBadge bookId={book.id} />
              <h1 className="text-[1.9rem] leading-tight font-extrabold">{book.title}</h1>
              <p className="mt-1 text-white/85">{book.authors.join(', ')}</p>
              <BookStats bookId={book.id} />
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
        <p className="rounded-xl border border-stone-200 bg-surface p-3 text-sm text-stone-700">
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

      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <ShelfMenu
            status={entry?.status ?? null}
            visibility={entry?.visibility ?? 'public'}
            onStatus={(status) => setShelf.mutate({ bookId: book.id, status })}
            onVisibility={(visibility) => setShelf.mutate({ bookId: book.id, visibility })}
            onRemove={() => remove.mutate(book.id)}
            onAddToList={() => setListOpen(true)}
          />
        </div>
        <button
          type="button"
          aria-label="Recommend to a friend"
          title={copy.book.passIt}
          onClick={() => setRecOpen(true)}
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-stone-300 text-brand-700 hover:bg-stone-100"
        >
          <Send className="size-5" aria-hidden />
        </button>
      </div>
      {entry && ['reading', 'paused', 'dnf'].includes(entry.status) && (
        <div className="flex flex-col gap-1.5" data-testid="book-progress-area">
          {entry.status === 'reading' ? (
            <div className="flex items-center gap-3">
              <BookProgress
                bookmark={entry.current_page}
                pageCount={editionPages({ ...entry, book })}
                className="min-w-0 flex-1"
              />
              <Link
                to={`/log?book=${book.id}`}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-on-primary"
              >
                <BookOpenCheck className="size-4" aria-hidden /> {copy.bookmark.log}
              </Link>
            </div>
          ) : null}
          {entry.status === 'reading' ? (
            <FinishEta
              bookId={book.id}
              bookmark={entry.current_page}
              pageCount={editionPages({ ...entry, book })}
            />
          ) : (
            <BookProgress
              bookmark={entry.current_page}
              pageCount={editionPages({ ...entry, book })}
              label={copy.bookmark.stoppedAt}
            />
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <BookmarkFixer
              bookId={book.id}
              bookmark={entry.current_page && entry.current_page > 0 ? entry.current_page : null}
            />
            <EditPages bookId={book.id} override={entry.page_count_override} catalogue={book.page_count} />
          </div>
        </div>
      )}
      {entry && entry.status !== 'want' && (
        <div className="flex items-center justify-between gap-3">
          <StarRating
            value={entry.rating}
            onChange={(rating) => setShelf.mutate({ bookId: book.id, rating })}
          />
          <span className="text-sm font-semibold text-stone-500">{copy.book.verdict}</span>
        </div>
      )}
      {rec && (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-stone-200 bg-surface p-3">
          <span className="font-book flex size-14 shrink-0 -rotate-3 items-center justify-center rounded-2xl bg-lime text-lg font-extrabold text-ink">
            {rec.fit}%
          </span>
          <p className="text-sm text-stone-700">
            <span className="font-bold text-stone-900">{copy.book.match}</span> {rec.reason}
          </p>
        </div>
      )}
      {entry?.status === 'read' && <ReadDates entry={entry} />}
      {entry && entry.status !== 'want' && <ReadThroughs entry={entry} />}
      {entry && entry.status !== 'want' && <ReviewBox entry={entry} />}

      {sent !== null && (
        <p role="status" className="text-center text-sm text-green-800">
          Sent to {sent} {sent === 1 ? 'friend' : 'friends'}.
        </p>
      )}
      {listOpen && <ListPicker bookId={book.id} onClose={() => setListOpen(false)} />}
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

      <MarginNotes bookId={book.id} />
      <BookTags bookId={book.id} canTag={!!entry && entry.status !== 'want'} />

      <h2 className="-mb-3 text-lg font-extrabold">About this book</h2>
      {book.description ? (
        <About text={cleanDescription(book.description)} />
      ) : (
        <p className="text-sm text-stone-500">
          {book.details_fetched_at ? copy.empty.description : copy.loading.description}
        </p>
      )}
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((s) => (
            <li key={s} className="rounded-full border border-stone-300 px-3 py-1 text-sm text-stone-700">
              {s}
            </li>
          ))}
        </ul>
      )}
      <BookReviews bookId={book.id} />
    </article>
  )
}

/** About four lines of the blurb, with Read more to open the rest. */
function About({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 320
  return (
    <div>
      <p
        id="book-about"
        className={`whitespace-pre-line leading-relaxed text-stone-700 ${long && !open ? 'line-clamp-4' : ''}`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls="book-about"
          onClick={() => setOpen((o) => !o)}
          className="mt-1 text-sm font-semibold text-brand-700"
        >
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  )
}
