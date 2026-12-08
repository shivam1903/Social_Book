import { Camera, Check, ChevronRight, FileUp, Library, Loader2, Search, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSetShelf, useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { BookSearch } from '@/features/books/BookSearch'
import { topAuthors, useSeriesByAuthors } from '@/features/books/yourAuthors'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import {
  useAddPastReads,
  useSeriesLookup,
  useShelfPhoto,
  type SeriesResult,
} from '@/features/books/pastReads'
import { normaliseReadWhen, ReadWhenPicker } from '@/features/books/ReadWhenPicker'
import { validateReadWhen, type ReadWhen } from '@/features/books/readWhen'
import { StarRating } from '@/features/books/StarRating'
import { cn } from '@/lib/utils'
import type { Book, BookSource, ShelfStatus } from '@/types/app'

type Tab = 'photo' | 'series' | 'search'
type Row = { key: string; title: string; author: string | null; book: Book | null; position?: number }

const POPULAR_SERIES = [
  'Harry Potter',
  'Percy Jackson',
  'Diary of a Wimpy Kid',
  'A to Z Mysteries',
  'Geronimo Stilton',
  'Nancy Drew',
  'The Hunger Games',
  'Magic Tree House',
]

/** Add many past reads at once: from photos of your books, a whole series, or search. */
export function AddPastReads() {
  const [tab, setTab] = useState<Tab>('photo')
  const [picked, setPicked] = useState<Map<string, { book: Book; source: BookSource }>>(new Map())
  const [sheet, setSheet] = useState(false)
  const [added, setAdded] = useState<{ books: Book[]; status: ShelfStatus } | null>(null)
  const { data: shelf = [] } = useShelf()
  const shelved = new Map(shelf.map((s) => [s.book_id, s.status]))
  // A series lookup ticks its books when it finishes, seconds after the click: read the shelf
  // as it is then, not as it was when the lookup started (it may not have loaded yet).
  const shelvedRef = useRef(shelved)
  shelvedRef.current = shelved
  const authors = topAuthors(shelf)

  // Auto-ticks (a whole series, a shelf photo) skip books already on a shelf; Read ones can't be
  // picked at all.
  const toggle = (book: Book, source: BookSource, on?: boolean) =>
    setPicked((prev) => {
      const now = shelvedRef.current
      if (on === true && now.has(book.id)) return prev
      if (now.get(book.id) === 'read' && !prev.has(book.id)) return prev
      const next = new Map(prev)
      if (on ?? !next.has(book.id)) next.set(book.id, { book, source })
      else next.delete(book.id)
      return next
    })

  if (added) return <Done {...added} onMore={() => setAdded(null)} />

  return (
    <section className="flex flex-col gap-4 pb-16">
      <div>
        <h1 className="text-2xl font-bold">Add books you’ve read</h1>
        <p className="mt-1 text-sm text-stone-600">
          Every book you’ve loved deserves a spot. Snap your bookshelf, pick a whole series, or search.
        </p>
      </div>
      <Link
        to="/import/library"
        className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm"
      >
        <FileUp className="size-5 shrink-0 text-brand-700" aria-hidden />
        <span className="flex-1">
          <span className="block font-semibold">Coming from Goodreads or StoryGraph?</span>
          <span className="text-stone-600">Move your whole library in, boxes and all, in one go.</span>
        </span>
        <ChevronRight className="size-4 text-stone-400" aria-hidden />
      </Link>
      <div role="tablist" className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm">
        {(
          [
            ['photo', 'Photo', Camera],
            ['series', 'Series', Library],
            ['search', 'Search', Search],
          ] as const
        ).map(([t, label, Icon]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'flex items-center justify-center gap-1 rounded-full py-1.5',
              tab === t && 'bg-surface font-semibold shadow-sm',
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {/* Tabs stay mounted so results survive switching. */}
      <div hidden={tab !== 'photo'}>
        <PhotoTab picked={picked} toggle={toggle} shelved={shelved} />
      </div>
      <div hidden={tab !== 'series'}>
        <SeriesTab picked={picked} toggle={toggle} shelved={shelved} authors={authors} />
      </div>
      <div hidden={tab !== 'search'}>
        <BookSearch
          suggestions={authors}
          suggestionsLabel="Authors you read"
          // Books you haven't read come first: you're here to add the ones that are missing.
          pushDown={(b) => shelved.get(b.id) === 'read'}
          renderAction={(b) =>
            shelved.get(b.id) === 'read' ? (
              <span className="flex items-center gap-1 text-sm text-stone-500">
                <Check className="size-4" aria-hidden /> On Read
              </span>
            ) : (
              <Button
                size="sm"
                variant={picked.has(b.id) ? 'secondary' : 'outline'}
                aria-pressed={picked.has(b.id)}
                onClick={() => toggle(b, 'self')}
              >
                {picked.has(b.id) ? <Check className="size-4" aria-hidden /> : null}
                {picked.has(b.id) ? 'Picked' : 'Pick'}
              </Button>
            )
          }
        />
      </div>

      {picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 px-4">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl bg-stone-900 p-3 pl-4 text-paper shadow-lg">
            <span className="text-sm">
              <b>{picked.size}</b> {picked.size === 1 ? 'book' : 'books'} picked
            </span>
            <Button size="sm" onClick={() => setSheet(true)}>
              Next
            </Button>
          </div>
        </div>
      )}
      {sheet && (
        <ConfirmSheet
          picked={[...picked.values()]}
          onClose={() => setSheet(false)}
          onDone={(books, status) => {
            setSheet(false)
            setPicked(new Map())
            setAdded({ books, status })
          }}
        />
      )}
    </section>
  )
}

type Shelved = Map<string, ShelfStatus>

type TabProps = {
  picked: Map<string, unknown>
  shelved: Shelved
  toggle: (book: Book, source: BookSource, on?: boolean) => void
}

function RowList({
  rows,
  picked,
  onToggle,
  numbered,
  shelved,
}: {
  rows: Row[]
  picked: Map<string, unknown>
  shelved: Shelved
  onToggle: (book: Book) => void
  numbered?: boolean
}) {
  return (
    <ul className="flex flex-col divide-y divide-stone-200">
      {rows.map((r) => {
        const on = r.book ? picked.has(r.book.id) : false
        const status = r.book ? shelved.get(r.book.id) : undefined
        return (
          <li key={r.key}>
            {r.book && status === 'read' ? (
              <div className="flex items-center gap-3 py-2" data-testid="already-shelved">
                <Check className="size-5 shrink-0 text-brand-600" aria-hidden />
                <BookCover book={r.book} className="w-10 shrink-0 opacity-70" />
                <span className="min-w-0 flex-1">
                  <span className="font-book line-clamp-2 font-semibold leading-snug text-stone-600">
                    {numbered && r.position ? `${r.position}. ` : ''}
                    {r.book.title}
                  </span>
                  <span className="block text-sm text-brand-700">Already on your Read shelf</span>
                </span>
              </div>
            ) : r.book ? (
              <label className="flex cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-brand-600"
                  checked={on}
                  onChange={() => onToggle(r.book!)}
                />
                <BookCover book={r.book} className="w-10 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="font-book line-clamp-2 font-semibold leading-snug">
                    {numbered && r.position ? `${r.position}. ` : ''}
                    {r.book.title}
                  </span>
                  <span className="block truncate text-sm text-stone-500">
                    {status ? `On your ${SHELF_LABELS[status]} shelf` : r.book.authors.join(', ')}
                  </span>
                </span>
              </label>
            ) : (
              <div className="flex items-center gap-3 py-2 text-stone-500">
                <span className="size-5 shrink-0" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="line-clamp-2">
                    {numbered && r.position ? `${r.position}. ` : ''}
                    {r.title}
                  </span>
                  <span className="text-xs">Not in our catalogue yet</span>
                </span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function PhotoTab({ picked, toggle, shelved }: TabProps) {
  const read = useShelfPhoto()
  const input = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    const list = [...files].slice(0, 5)
    setNotes([])
    for (const [i, file] of list.entries()) {
      setProgress(list.length > 1 ? `Reading photo ${i + 1} of ${list.length}…` : 'Reading the spines…')
      try {
        const res = await read.mutateAsync(file)
        if (res.note) setNotes((n) => [...n, res.note!])
        setRows((prev) => {
          const seen = new Set(prev.map((r) => r.book?.id ?? r.key))
          const fresh = res.found
            .filter((f) => !f.book || !seen.has(f.book.id))
            .map((f, j) => ({ key: `${Date.now()}-${i}-${j}`, ...f }))
          return [...prev, ...fresh]
        })
        for (const f of res.found) if (f.book) toggle(f.book, 'photo', true)
      } catch (e) {
        setNotes((n) => [...n, e instanceof Error ? e.message : 'That photo could not be read.'])
      }
    }
    setProgress(null)
    if (input.current) input.current.value = ''
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border border-stone-200 bg-surface p-4 text-sm text-stone-600">
        Take or upload photos of your books: covers facing you or spines on a shelf, one book or a whole row.
        Make sure the titles are in focus. Up to 5 photos at a time.
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Book photos"
        onChange={(e) => void onFiles(e.target.files)}
      />
      <Button size="lg" disabled={Boolean(progress)} onClick={() => input.current?.click()}>
        {progress ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <Camera className="size-5" aria-hidden />
        )}
        {progress ?? (rows.length ? 'Add more photos' : 'Take or choose photos')}
      </Button>
      {notes.map((n, i) => (
        <p key={i} role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {n}
        </p>
      ))}
      {rows.length > 0 && (
        <>
          <p className="text-sm text-stone-600">
            Found {rows.filter((r) => r.book).length}{' '}
            {rows.filter((r) => r.book).length === 1 ? 'book' : 'books'}. Untick any that aren’t yours.
          </p>
          <RowList rows={rows} picked={picked} shelved={shelved} onToggle={(b) => toggle(b, 'photo')} />
        </>
      )}
    </div>
  )
}

function SeriesTab({ picked, toggle, shelved, authors }: TabProps & { authors: string[] }) {
  const lookup = useSeriesLookup()
  const readIds = new Set([...shelved].filter(([, st]) => st === 'read').map(([id]) => id))
  const yours = useSeriesByAuthors(authors, readIds)
  // Series by authors you read first (unfinished ones), then popular series to fill the row.
  const chips = [
    ...yours.map((s) => ({ name: s.name, hint: s.read ? `${s.read}/${s.total} read` : (s.author ?? '') })),
    ...POPULAR_SERIES.filter((p) => !yours.some((y) => y.name.toLowerCase() === p.toLowerCase())).map(
      (name) => ({ name, hint: '' }),
    ),
  ].slice(0, 8)
  const [name, setName] = useState('')
  const [result, setResult] = useState<SeriesResult | null>(null)

  async function find(q: string) {
    setName(q)
    setResult(null)
    const res = await lookup.mutateAsync(q).catch(() => null)
    if (!res) return
    setResult(res)
    for (const b of res.books) if (b.book) toggle(b.book, 'series', true)
  }

  const books = result?.books.filter((b) => b.book).map((b) => b.book!) ?? []
  // Books already on a shelf aren't ticked by "Tick all".
  const open = books.filter((b) => !shelved.has(b.id))
  const already = books.filter((b) => shelved.get(b.id) === 'read').length
  const allOn = open.length > 0 && open.every((b) => picked.has(b.id))

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim().length >= 2) void find(name.trim())
        }}
      >
        <Input
          aria-label="Series name"
          placeholder="Series name, e.g. Percy Jackson"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={lookup.isPending || name.trim().length < 2}>
          Find
        </Button>
      </form>
      {yours.length > 0 && (
        <p className="-mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">
          Series by authors you read
        </p>
      )}
      <ul
        className="flex flex-wrap gap-1.5"
        aria-label={yours.length ? 'Suggested series' : 'Popular series'}
      >
        {chips.map((s) => (
          <li key={s.name}>
            <button
              type="button"
              disabled={lookup.isPending}
              onClick={() => void find(s.name)}
              className="rounded-full border border-stone-300 bg-surface px-3 py-1 text-sm text-stone-700 hover:border-brand-500"
            >
              {s.name}
              {s.hint && <span className="ml-1 text-xs text-stone-400">{s.hint}</span>}
            </button>
          </li>
        ))}
      </ul>
      {lookup.isPending && (
        <p className="flex items-center gap-2 text-sm text-stone-500">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Looking up the books in this series. The
          first lookup of a long series can take up to a minute.
        </p>
      )}
      {lookup.error && (
        <p role="alert" className="text-sm text-red-700">
          {lookup.error.message}
        </p>
      )}
      {result && !result.series && (
        <p className="text-sm text-stone-600">No saga by that name in our stacks. Check the spelling?</p>
      )}
      {result?.series && (
        <div className="flex flex-col gap-2">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-tight">{result.series}</h2>
              <p className="text-sm text-stone-500">
                {result.author ? `${result.author} · ` : ''}
                {result.books.length} books
                {books.length < result.books.length ? `, ${books.length} found` : ''}
                {already ? `, ${already} already read` : ''}
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={!open.length}
              onClick={() => open.forEach((b) => toggle(b, 'series', !allOn))}
            >
              {allOn ? 'Untick all' : 'Tick all'}
            </Button>
          </div>
          <p className="text-sm text-stone-600">Untick the ones you haven’t read.</p>
          <RowList
            numbered
            rows={result.books.map((b) => ({
              key: `${b.position}-${b.title}`,
              title: b.title,
              author: result.author,
              book: b.book,
              position: b.position,
            }))}
            picked={picked}
            shelved={shelved}
            onToggle={(b) => toggle(b, 'series')}
          />
        </div>
      )}
    </div>
  )
}

function ConfirmSheet({
  picked,
  onClose,
  onDone,
}: {
  picked: { book: Book; source: BookSource }[]
  onClose: () => void
  onDone: (books: Book[], status: ShelfStatus) => void
}) {
  const add = useAddPastReads()
  const [status, setStatus] = useState<ShelfStatus>('read')
  const [when, setWhen] = useState<ReadWhen>({ kind: 'unknown' })
  const effective = normaliseReadWhen(when)
  const invalid = status === 'read' && validateReadWhen(effective) !== null

  async function save() {
    // Group by where each pick came from, so the shelf remembers it.
    const bySource = new Map<BookSource, string[]>()
    for (const p of picked) bySource.set(p.source, [...(bySource.get(p.source) ?? []), p.book.id])
    for (const [source, bookIds] of bySource)
      await add.mutateAsync({ bookIds, status, when: effective, source })
    onDone(
      picked.map((p) => p.book),
      status,
    )
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Add to your shelves"
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex max-h-[85vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            Add {picked.length} {picked.length === 1 ? 'book' : 'books'}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        <div role="radiogroup" aria-label="Shelf" className="grid grid-cols-3 gap-2">
          {(
            [
              ['read', 'Read'],
              ['reading', 'Reading now'],
              ['want', 'Want to read'],
            ] as const
          ).map(([s, label]) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                'rounded-full border px-2 py-2 text-sm font-medium',
                status === s
                  ? 'border-brand-600 bg-brand-600 text-on-primary'
                  : 'border-stone-300 bg-surface',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {status === 'read' && (
          <>
            <ReadWhenPicker
              value={when}
              onChange={setWhen}
              legend={picked.length === 1 ? 'When did you read it?' : 'When did you read them?'}
            />
            <p className="text-xs text-stone-500">
              This applies to every book here. You can change one book’s dates on its page later.
            </p>
          </>
        )}
        {add.error && (
          <p role="alert" className="text-sm text-red-700">
            Could not add them. {add.error.message}
          </p>
        )}
        <Button size="lg" disabled={invalid || add.isPending} onClick={() => void save()}>
          {add.isPending && <Loader2 className="size-5 animate-spin" aria-hidden />}
          Add to {SHELF_LABELS[status]}
        </Button>
      </div>
    </div>
  )
}

function Done({ books, status, onMore }: { books: Book[]; status: ShelfStatus; onMore: () => void }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-2xl bg-green-50 p-4 text-green-900">
        <p className="font-semibold">
          Added {books.length} {books.length === 1 ? 'book' : 'books'}.
        </p>
        <p className="mt-1 text-sm">
          {status === 'read'
            ? 'Rate them below, or open one to write a review. Your For you list is updating with them.'
            : status === 'reading'
              ? 'They’re on your Reading shelf. Log a session when you read.'
              : 'They’re on your Want to read shelf.'}
        </p>
      </div>
      {status === 'read' && <QuickRate books={books} />}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onMore}>
          Add more
        </Button>
        <Link to={`/shelves?tab=${status}`} className="flex-1">
          <Button className="w-full">See my shelves</Button>
        </Link>
      </div>
    </section>
  )
}

function QuickRate({ books }: { books: Book[] }) {
  const { data: shelf = [] } = useShelf()
  const setShelf = useSetShelf()
  const rating = new Map(shelf.map((s) => [s.book_id, s.rating]))
  return (
    <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface px-3">
      {books.map((b) => (
        <li key={b.id} className="flex items-center gap-3 py-2">
          <BookCover book={b} className="w-10 shrink-0" />
          <span className="min-w-0 flex-1">
            <Link to={`/book/${b.id}`} className="font-book line-clamp-1 font-semibold">
              {b.title}
            </Link>
            <StarRating
              size="sm"
              value={rating.get(b.id) ?? null}
              onChange={(r) => setShelf.mutate({ bookId: b.id, rating: r })}
            />
          </span>
          <Link to={`/book/${b.id}#review`} className="shrink-0 text-sm font-medium text-brand-600">
            Review
          </Link>
        </li>
      ))}
    </ul>
  )
}
