import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Plus, RefreshCw, Sparkles, ThumbsDown } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSetShelf, useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { listQueryFrom, rebuildRecList, useRecList, type ListItem } from '@/features/recs/lists'
import { useDismiss } from '@/features/recs/api'
import { cn } from '@/lib/utils'

export function RecListPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const q = listQueryFrom(params)
  const { session } = useAuth()
  const qc = useQueryClient()
  const { data, isPending, error } = useRecList(q)
  const { data: shelf = [] } = useShelf()
  const [rebuilding, setRebuilding] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const onShelf = new Set(shelf.map((s) => s.book_id))

  async function rebuild() {
    if (!q) return
    setRebuilding(true)
    try {
      const list = await rebuildRecList(q)
      qc.setQueryData(['rec-list', session?.user.id, q], list)
      setHidden(new Set())
    } finally {
      setRebuilding(false)
    }
  }

  const heading =
    data?.title ??
    (q ? [q.moods.join(', '), q.genres.join(', ')].filter(Boolean).join(' ') || q.ask : 'Your list')
  const items = (data?.items ?? []).filter((i) => !hidden.has(i.book_id))

  return (
    <section className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="-ml-1 flex w-fit items-center gap-1 rounded-full px-1 py-1 text-sm text-stone-600"
      >
        <ArrowLeft className="size-4" aria-hidden /> For you
      </button>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight">{heading}</h1>
          {q &&
            (q.moods.length > 0 || q.genres.length > 0) &&
            (q.moods.length + q.genres.length > 1 || q.ask) && (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Your picks">
                {[...q.moods, ...q.genres].map((p) => (
                  <li
                    key={p}
                    className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700"
                  >
                    {p}
                  </li>
                ))}
              </ul>
            )}
          {q?.ask && <p className="mt-1 text-sm text-stone-500">“{q.ask}”</p>}
        </div>
        <button
          type="button"
          aria-label="Make a fresh list"
          title="Make a fresh list"
          onClick={rebuild}
          disabled={rebuilding || isPending}
          className="shrink-0 rounded-full p-2 hover:bg-stone-100 disabled:opacity-50"
        >
          <RefreshCw className={cn('size-5', rebuilding && 'animate-spin')} aria-hidden />
        </button>
      </div>

      {!q ? (
        <p className="text-stone-500">
          That list link is incomplete.{' '}
          <Link to="/for-you" className="text-brand-600">
            Back to For you
          </Link>
        </p>
      ) : isPending || rebuilding ? (
        <div className="flex flex-col gap-3" aria-busy>
          <p className="flex items-center gap-2 text-sm text-stone-500">
            <Sparkles className="size-4 animate-pulse text-mark-400" aria-hidden /> The librarian is off to
            the stacks. Back in a few seconds.
          </p>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-stone-200" />
          ))}
        </div>
      ) : error ? (
        <p role="alert" className="rounded-2xl border border-stone-200 bg-surface p-4 text-sm text-stone-700">
          {error.message}
        </p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-stone-200 bg-surface p-6 text-center text-stone-600">
          The stacks came up empty. Try other words, or add a few books you loved so our librarian learns your
          taste.
        </p>
      ) : (
        <>
          {data?.curated && (
            <p className="-mt-2 flex items-center gap-1.5 text-xs text-stone-500">
              <Sparkles className="size-3.5" aria-hidden /> Chosen by Gemini from books close to your taste
            </p>
          )}
          <ol className="flex flex-col gap-3">
            {items.map((it, i) => (
              <ListCard
                key={it.book_id}
                item={it}
                n={i + 1}
                onShelf={onShelf.has(it.book_id)}
                onPass={() => setHidden((h) => new Set(h).add(it.book_id))}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

function ListCard({
  item,
  n,
  onShelf,
  onPass,
}: {
  item: ListItem
  n: number
  onShelf: boolean
  onPass: () => void
}) {
  const setShelf = useSetShelf()
  const dismiss = useDismiss()
  return (
    <li className="flex gap-3 rounded-2xl border border-stone-200 bg-surface p-3" data-testid="list-item">
      <Link to={`/book/${item.book_id}`} className="relative shrink-0">
        <BookCover book={item.book} className="w-16" />
        <span
          className="font-book absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-on-primary"
          aria-hidden
        >
          {n}
        </span>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <Link to={`/book/${item.book_id}`} className="font-book line-clamp-2 font-semibold leading-tight">
          {item.book.title}
        </Link>
        <p className="truncate text-sm text-stone-500">{item.book.authors.slice(0, 2).join(', ')}</p>
        {item.fit !== null && (
          <p className="mt-1 text-xs">
            <span className="rounded-full bg-mark-100 px-2 py-0.5 font-semibold text-mark-600">
              {item.fit}% match
            </span>
          </p>
        )}
        <p className="mt-1.5 text-sm text-stone-700">{item.reason}</p>
        <div className="mt-auto flex items-center justify-end gap-2 pt-2">
          {onShelf ? (
            <span className="flex items-center gap-1 text-sm font-medium text-brand-600">
              <Check className="size-4" aria-hidden /> On your shelves
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShelf.mutate({ bookId: item.book_id, status: 'want', source: 'for_you' })}
                className="flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-600 px-3 py-1 text-sm font-medium text-on-primary"
              >
                <Plus className="size-4" aria-hidden /> Want to read
              </button>
              <button
                type="button"
                onClick={() => {
                  dismiss.mutate(item.book_id)
                  onPass()
                }}
                aria-label="Not for me"
                title="Not for me"
                className="flex items-center gap-1 whitespace-nowrap rounded-full border border-stone-300 px-3 py-1 text-sm"
              >
                <ThumbsDown className="size-4" aria-hidden /> Pass
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  )
}
