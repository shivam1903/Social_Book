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
import { copy } from '@/copy'
import { MatchChip } from '@/components/ui/stickers'
import { EmptyState } from '@/components/EmptyState'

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
        'flex gap-3 rounded-[var(--radius-card)] border bg-surface p-3',
        featured ? 'gap-4 border-brand-200 p-4 shadow-sm' : 'border-stone-200',
      )}
      data-testid="rec"
    >
      <Link to={`/book/${rec.book_id}`} className="shrink-0">
        <BookCover book={rec.book} className={featured ? 'w-28 shadow-lg' : 'w-16'} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        {featured && (
          <span className="mb-1.5 inline-flex -rotate-2 self-start rounded-full bg-coral px-2.5 py-0.5 text-xs font-extrabold text-ink">
            {copy.picks.top}
          </span>
        )}
        <Link
          to={`/book/${rec.book_id}`}
          className={cn('font-book line-clamp-2 leading-tight font-extrabold', featured && 'text-xl')}
        >
          {rec.book.title}
        </Link>
        <p className="truncate text-sm text-stone-500">{rec.book.authors.slice(0, 2).join(', ')}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <MatchChip fit={rec.fit} />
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

/** The top pick on its own, then the rest in rows by where they came from. */
function PickRows({ items, onShelf, grouped }: { items: Rec[]; onShelf: Set<string>; grouped: boolean }) {
  const [top, ...rest] = items
  const card = (r: Rec, featured = false) => (
    <RecCard key={r.book_id} rec={r} onShelf={onShelf.has(r.book_id)} featured={featured} />
  )
  if (!grouped) return <ul className="flex flex-col gap-3">{items.map((r, i) => card(r, i === 0))}</ul>
  const rows = (['friend', 'video', 'taste'] as const)
    .map((source) => ({ source, recs: rest.filter((r) => r.source === source) }))
    .filter((row) => row.recs.length > 0)
  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-3">{card(top, true)}</ul>
      {rows.map((row) => (
        <section key={row.source} aria-label={copy.picks.rows[row.source]} className="flex flex-col gap-2">
          <h2 className="text-lg leading-tight font-extrabold">{copy.picks.rows[row.source]}</h2>
          <ul className="flex flex-col gap-3">{row.recs.map((r) => card(r))}</ul>
        </section>
      ))}
    </div>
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
        <h1 className="text-[1.9rem] leading-tight font-extrabold">For you</h1>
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
          ? copy.hints.upNext
          : tab === 'lists'
            ? copy.hints.lists
            : tab === 'friends'
              ? copy.hints.fromFriends
              : copy.hints.picks}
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
        tab === 'up_next' ? (
          <EmptyState title={copy.empty.tbrTitle}>{copy.empty.upNext}</EmptyState>
        ) : (
          <EmptyState
            title="Our librarian needs a hint"
            sticker="hmm"
            actions={
              <Link
                to="/profile/taste"
                className="rounded-full bg-brand-600 py-3 text-center font-bold text-on-primary"
              >
                Set your taste
              </Link>
            }
          >
            Rate a few books or set your taste, and the shelves will start whispering.
          </EmptyState>
        )
      ) : (
        <PickRows items={items} onShelf={onShelf} grouped={tab === 'discover'} />
      )}
    </section>
  )
}
