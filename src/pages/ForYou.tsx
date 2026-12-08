import { Check, Link2, Play, Plus, RefreshCw, Sparkles, ThumbsDown, Users } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useSetShelf, useShelf } from '@/features/books/api'
import { BookCover } from '@/features/books/BookCover'
import { useDismiss, useRecs, useRefreshRecs, type Rec } from '@/features/recs/api'
import { ListsPanel } from '@/features/recs/ListsPanel'
import { NextInSeries } from '@/features/recs/NextInSeries'
import { FromFriends } from '@/features/friends/FromFriends'
import { useReceivedRecs } from '@/features/friends/recs'
import { cn } from '@/lib/utils'

const SOURCE_LABEL: Record<Rec['source'], string> = {
  friend: 'From a friend',
  video: 'From a video',
  taste: 'Your taste',
}
const SOURCE_ICON: Record<Rec['source'], typeof Users> = { friend: Users, video: Play, taste: Sparkles }

type Tab = 'discover' | 'lists' | 'friends' | 'up_next'
const TAB_LABEL: Record<Tab, string> = {
  discover: 'Picks',
  lists: 'Lists',
  friends: 'Friends',
  up_next: 'Up next',
}

function RecCard({ rec, onShelf, featured }: { rec: Rec; onShelf: boolean; featured?: boolean }) {
  const setShelf = useSetShelf()
  const dismiss = useDismiss()
  const Icon = SOURCE_ICON[rec.source]
  return (
    <li
      className={cn(
        'flex gap-3 rounded-2xl border bg-surface p-3',
        featured ? 'gap-4 border-brand-200 p-4' : 'border-stone-200',
      )}
      data-testid="rec"
    >
      <Link to={`/book/${rec.book_id}`} className="shrink-0">
        <BookCover book={rec.book} className={featured ? 'w-24 shadow-md' : 'w-16'} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        {featured && <p className="mb-1 text-xs font-semibold text-brand-600">Top pick</p>}
        <Link
          to={`/book/${rec.book_id}`}
          className={cn('font-book line-clamp-2 font-semibold leading-tight', featured && 'text-lg')}
        >
          {rec.book.title}
        </Link>
        <p className="truncate text-sm text-stone-500">{rec.book.authors.slice(0, 2).join(', ')}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className="whitespace-nowrap rounded-full bg-mark-100 px-2 py-0.5 font-semibold text-mark-600"
            aria-label={`${rec.fit}% fit`}
          >
            {rec.fit}% match
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap text-stone-500">
            <Icon className="size-3.5" aria-hidden /> {SOURCE_LABEL[rec.source]}
          </span>
        </div>
        <p className={cn('mt-1.5 text-sm text-stone-700', !featured && 'line-clamp-3')}>{rec.reason}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <span className="flex-1" />
          {rec.list === 'discover' &&
            (onShelf ? (
              <span className="flex items-center gap-1 text-sm font-medium text-brand-600">
                <Check className="size-4" aria-hidden /> Added
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShelf.mutate({ bookId: rec.book_id, status: 'want', source: 'for_you' })}
                className="flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-600 px-3 py-1 text-sm font-medium text-on-primary"
              >
                <Plus className="size-4" aria-hidden /> Add
              </button>
            ))}
          <button
            type="button"
            onClick={() => dismiss.mutate(rec.book_id)}
            aria-label="Not for me"
            title="Not for me"
            className="flex items-center gap-1 whitespace-nowrap rounded-full border border-stone-300 px-3 py-1 text-sm"
          >
            <ThumbsDown className="size-4" aria-hidden /> Pass
          </button>
        </div>
      </div>
    </li>
  )
}

export function ForYou() {
  const [params, setParams] = useSearchParams()
  const t = params.get('tab')
  const tab: Tab = t === 'up_next' || t === 'lists' || t === 'friends' ? t : 'discover'
  const setTab = (next: Tab) => setParams(next === 'discover' ? {} : { tab: next }, { replace: true })
  const { data = [], isPending } = useRecs()
  const { data: shelf = [] } = useShelf()
  const refresh = useRefreshRecs()
  const asked = useRef(false)
  const onShelf = new Set(shelf.map((s) => s.book_id))

  // First visit (or a stale list): build it.
  useEffect(() => {
    if (isPending || asked.current) return
    const age = data[0] ? Date.now() - new Date(data[0].generated_at).getTime() : Infinity
    if (age > 24 * 3600_000) {
      asked.current = true
      refresh.mutate()
    }
  }, [isPending, data, refresh])

  const items = data.filter((r) => r.list === tab)
  const { data: received = [] } = useReceivedRecs()
  const newFromFriends = received.filter((r) => !r.seen_at).length
  const counts = {
    up_next: data.filter((r) => r.list === 'up_next').length,
    discover: data.filter((r) => r.list === 'discover').length,
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">For you</h1>
        <div className="flex gap-1">
          <Link
            to="/import"
            className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-brand-600 hover:bg-brand-50"
          >
            <Link2 className="size-4" aria-hidden /> Import
          </Link>
          <button
            type="button"
            aria-label="Refresh recommendations"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending}
            className="rounded-full p-2 hover:bg-stone-100"
          >
            <RefreshCw className={cn('size-5', refresh.isPending && 'animate-spin')} aria-hidden />
          </button>
        </div>
      </div>
      <div role="tablist" className="grid grid-cols-4 rounded-full bg-stone-100 p-1 text-sm">
        {(['discover', 'lists', 'friends', 'up_next'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('rounded-full py-1.5', tab === t && 'bg-surface font-semibold shadow-sm')}
          >
            {TAB_LABEL[t]}{' '}
            {t === 'friends'
              ? newFromFriends > 0 && (
                  <span className="rounded-full bg-mark-400 px-1.5 text-xs font-semibold text-stone-900">
                    {newFromFriends}
                  </span>
                )
              : t !== 'lists' && <span className="text-stone-500">{counts[t]}</span>}
          </button>
        ))}
      </div>
      <p className="-mt-1 text-sm text-stone-500">
        {tab === 'up_next'
          ? 'Your to-be-read pile, stacked with the best fit on top.'
          : tab === 'lists'
            ? 'Tell us a mood and our librarian pulls a stack, fresh off the cart.'
            : tab === 'friends'
              ? 'Books your friends slipped into your hands. They’re waiting on your Want to read shelf too.'
              : 'Hand-picked by our librarian: books that rhyme with the ones you love, plus friends’ and video picks.'}
      </p>
      {tab === 'discover' && <NextInSeries onShelf={onShelf} />}
      {tab === 'lists' ? (
        <ListsPanel />
      ) : tab === 'friends' ? (
        <FromFriends />
      ) : isPending || (refresh.isPending && !data.length) ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-stone-200" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-stone-200 bg-surface p-6 text-center text-stone-600">
          {tab === 'up_next' ? (
            <>Your to-be-read pile is suspiciously short. Grab a few from Picks or Lists.</>
          ) : (
            <>
              Our librarian needs a hint. Rate a few books or{' '}
              <Link to="/profile/taste" className="font-medium text-brand-600">
                set your taste
              </Link>{' '}
              and the shelves will start whispering.
            </>
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((r, i) => (
            <RecCard key={r.book_id} rec={r} onShelf={onShelf.has(r.book_id)} featured={i === 0} />
          ))}
        </ul>
      )}
    </section>
  )
}
