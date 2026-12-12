import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { useSetBookmark } from '@/features/logs/api'

/**
 * After an import brings in Currently Reading books: "Where are you in these books?", a page
 * per book that sets the bookmark (no pages logged). Skippable, asked once per import.
 */
export function WhereAreYou({ bookIds }: { bookIds: string[] }) {
  const { data: shelf = [] } = useShelf()
  const setBookmark = useSetBookmark()
  const [pages, setPages] = useState<Record<string, string>>({})
  const [done, setDone] = useState<'saved' | 'skipped' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const books = shelf.filter((s) => bookIds.includes(s.book_id) && s.status === 'reading')

  if (done === 'skipped' || books.length === 0) return null
  if (done === 'saved')
    return (
      <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-900">
        {copy.bookmark.importSaved}
      </p>
    )

  const filled = books.filter((b) => {
    const n = Number(pages[b.book_id])
    return (pages[b.book_id] ?? '').trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 20000
  })

  async function save() {
    setBusy(true)
    setError(null)
    try {
      for (const b of filled)
        await setBookmark.mutateAsync({ bookId: b.book_id, page: Number(pages[b.book_id]) })
      setDone('saved')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="where-are-you"
      data-testid="where-are-you"
      className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-surface p-4"
    >
      <div>
        <h2 id="where-are-you" className="font-extrabold">
          {copy.bookmark.importTitle}
        </h2>
        <p className="text-sm text-stone-600">{copy.bookmark.importHelp}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {books.map((b) => (
          <li key={b.book_id} className="flex items-center gap-3">
            <BookCover book={b.book} tilt={false} className="w-9 shrink-0" />
            <span className="font-book min-w-0 flex-1 truncate text-sm font-semibold">{b.book.title}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={20000}
              aria-label={`Page you're on in ${b.book.title}`}
              placeholder="Page"
              value={pages[b.book_id] ?? ''}
              onChange={(e) => setPages((p) => ({ ...p, [b.book_id]: e.target.value }))}
              className="w-24"
            />
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={() => void save()} disabled={busy || filled.length === 0}>
          {copy.bookmark.importSave}
        </Button>
        <Button variant="ghost" onClick={() => setDone('skipped')}>
          {copy.bookmark.importSkip}
        </Button>
      </div>
    </section>
  )
}
