import { ArrowLeft, Check, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BookCover } from '@/features/books/BookCover'
import { BookSearch } from '@/features/books/BookSearch'
import { useShelf } from '@/features/books/api'
import { cn } from '@/lib/utils'
import type { Book } from '@/types/app'
import { copy } from '@/copy'
import { useFriendShelf } from './api'
import { useSendRecs } from './recs'

type PickedBook = Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'>

const SHELF_LABEL = {
  reading: 'Reading',
  read: 'Read',
  want: 'Want to read',
  paused: 'Paused',
  dnf: 'Didn’t finish',
}

/**
 * From a friend's profile: choose a book from your shelves or search, add a note, send.
 * Uses the same friend_recs flow as the book page's Recommend, so the book lands on their
 * Want to read list and in their notifications.
 */
export function RecommendToFriend({
  friend,
  onClose,
}: {
  friend: { id: string; name: string }
  onClose: (sentTitle?: string) => void
}) {
  const [tab, setTab] = useState<'shelf' | 'search'>('shelf')
  const [book, setBook] = useState<PickedBook | null>(null)
  const [note, setNote] = useState('')
  const [share, setShare] = useState(true)
  const { data: shelf = [], isPending: shelfPending } = useShelf()
  const { data: theirs = [] } = useFriendShelf(friend.id)
  const send = useSendRecs()
  const theyHave = new Map(theirs.map((t) => [t.book_id, t.status]))

  // Books you loved first, then finished, then the rest; one row per book.
  const order = { read: 0, reading: 1, paused: 2, want: 3, dnf: 4 } as const
  const mine = [...shelf]
    .filter((s) => s.book)
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || order[a.status] - order[b.status])

  async function submit() {
    if (!book) return
    await send.mutateAsync({ bookId: book.id, to: [friend.id], note, share })
    onClose(book.title)
  }

  const haveNote = (id: string) => {
    const s = theyHave.get(id)
    return s ? `On their ${s === 'read' ? 'Read' : s === 'reading' ? 'Reading' : 'Want to read'} shelf` : null
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/30 mid:items-center" onClick={() => onClose()}>
      <div
        role="dialog"
        aria-label={`Recommend a book to ${friend.name}`}
        className="mx-auto flex max-h-[85vh] w-full max-w-lg flex-col gap-3 rounded-t-3xl bg-surface p-4 mid:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          {book && (
            <button type="button" onClick={() => setBook(null)} aria-label="Pick another book">
              <ArrowLeft className="size-5" />
            </button>
          )}
          <h2 className="min-w-0 flex-1 truncate font-extrabold">Recommend a book to {friend.name}</h2>
          <button type="button" onClick={() => onClose()} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        {book ? (
          <>
            <div className="flex items-center gap-3 rounded-2xl border border-stone-200 p-3">
              <BookCover book={book} tilt={false} className="w-12 shrink-0" />
              <span className="min-w-0">
                <span className="font-book line-clamp-2 font-semibold leading-snug">{book.title}</span>
                <span className="block truncate text-sm text-stone-500">{book.authors.join(', ')}</span>
                {haveNote(book.id) && (
                  <span className="block text-xs font-medium text-brand-700">{haveNote(book.id)}</span>
                )}
              </span>
            </div>
            <Input
              aria-label="Note"
              placeholder="Why they'll love it (optional)"
              value={note}
              maxLength={300}
              autoFocus
              onChange={(e) => setNote(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
              Also share to my feed
            </label>
            <Button onClick={submit} disabled={send.isPending}>
              {send.isPending ? copy.saving.recommend : `Send to ${friend.name}`}
            </Button>
            {send.error && <p className="text-sm text-red-700">{send.error.message}</p>}
          </>
        ) : (
          <>
            <div role="tablist" aria-label="Pick from" className="flex gap-1 rounded-full bg-stone-100 p-1">
              {(
                [
                  ['shelf', 'My shelves'],
                  ['search', 'Search'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={cn(
                    'flex-1 rounded-full py-1.5 text-sm font-semibold',
                    tab === key ? 'bg-surface text-stone-900 shadow-sm' : 'text-stone-500',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="-mx-4 flex-1 overflow-y-auto px-4">
              {tab === 'search' ? (
                <BookSearch autoFocus onOpen={(b) => setBook(b)} />
              ) : shelfPending ? (
                <p className="text-stone-500">{copy.loading.shelves}</p>
              ) : mine.length === 0 ? (
                <p className="text-sm text-stone-600">Your shelves are empty. Search for any book instead.</p>
              ) : (
                <ul aria-label="My shelves" className="flex flex-col divide-y divide-stone-200">
                  {mine.map((s) => (
                    <li key={s.book_id}>
                      <button
                        type="button"
                        onClick={() => setBook(s.book)}
                        className="flex w-full items-center gap-3 py-2 text-left"
                      >
                        <BookCover book={s.book} tilt={false} className="w-10 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="font-book line-clamp-2 text-sm font-semibold leading-snug">
                            {s.book.title}
                          </span>
                          <span className="block truncate text-xs text-stone-500">
                            {haveNote(s.book_id) ??
                              `${SHELF_LABEL[s.status]}${s.favourite ? ' · favourite' : ''}`}
                          </span>
                        </span>
                        {theyHave.has(s.book_id) && (
                          <Check className="size-4 shrink-0 text-brand-600" aria-label="They have it" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
