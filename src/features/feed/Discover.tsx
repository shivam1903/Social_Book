import { Flame, Sparkles, TrendingUp, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BookCover } from '@/features/books/BookCover'
import { FollowButton } from '@/features/friends/FollowButton'
import type { Book } from '@/types/app'
import { useIsDesk } from '@/lib/useMediaQuery'
import { useOutsideLists, usePopularHere, useSuggestedReaders } from './discoverApi'

type ShelfBook = Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'> & { note?: string }

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}

function BookStrip({ books, loading, label }: { books: ShelfBook[]; loading: boolean; label: string }) {
  if (loading)
    return (
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="aspect-[2/3] w-24 shrink-0 animate-pulse rounded-md bg-stone-200" />
        ))}
      </div>
    )
  return (
    <ul aria-label={label} className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
      {books.map((b) => (
        <li key={b.id} className="w-24 shrink-0 snap-start">
          <Link to={`/book/${b.id}`} className="flex flex-col gap-1">
            <BookCover book={b} className="w-24" />
            <span className="font-book line-clamp-2 text-xs font-semibold leading-tight">{b.title}</span>
            <span className="truncate text-[11px] text-stone-500">{b.note ?? b.authors[0]}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Something to look at when friends are quiet: books and readers from beyond your circle. */
export function Discover({ compact = false }: { compact?: boolean }) {
  const popular = usePopularHere()
  const outside = useOutsideLists()
  const readers = useSuggestedReaders()
  const desk = useIsDesk()

  const here = (popular.data ?? []).map((b) => ({
    ...b,
    note: `${b.readers} ${b.readers === 1 ? 'reader' : 'readers'} here`,
  }))
  const trending = outside.data?.trending ?? []
  const fresh = outside.data?.fresh ?? []

  // Above the first post: what readers here are shelving. Only when that list is too thin does
  // the Open Library trending list stand in, so the strip is never empty. Laptops already show
  // the popular list in the side rail, so there the strip only appears as that fallback.
  if (compact) {
    if (here.length >= 3)
      return desk ? null : (
        <Section
          icon={<Flame className="size-5 text-brand-600" aria-hidden />}
          title="Popular on Social Book"
        >
          <BookStrip books={here} loading={false} label="Popular on Social Book" />
        </Section>
      )
    if (popular.isPending) return null
    return trending.length ? (
      <Section icon={<TrendingUp className="size-5 text-brand-600" aria-hidden />} title="Trending this week">
        <BookStrip books={trending} loading={false} label="Trending this week" />
      </Section>
    ) : null
  }

  return (
    <div className="flex flex-col gap-6">
      {here.length >= 3 && (
        <Section
          icon={<Flame className="size-5 text-brand-600" aria-hidden />}
          title="Popular on Social Book"
        >
          <BookStrip books={here} loading={false} label="Popular on Social Book" />
        </Section>
      )}
      {(outside.isPending || trending.length > 0) && (
        <Section
          icon={<TrendingUp className="size-5 text-brand-600" aria-hidden />}
          title="Trending this week"
        >
          <BookStrip books={trending} loading={outside.isPending} label="Trending this week" />
        </Section>
      )}
      {(outside.isPending || fresh.length > 0) && (
        <Section
          icon={<Sparkles className="size-5 text-brand-600" aria-hidden />}
          title="New and talked about"
        >
          <BookStrip books={fresh} loading={outside.isPending} label="New and talked about" />
        </Section>
      )}
      {here.length > 0 && here.length < 3 && (
        <Section
          icon={<Flame className="size-5 text-brand-600" aria-hidden />}
          title="Popular on Social Book"
        >
          <BookStrip books={here} loading={false} label="Popular on Social Book" />
        </Section>
      )}
      {(readers.data?.length ?? 0) > 0 && (
        <Section icon={<Users className="size-5 text-brand-600" aria-hidden />} title="Readers to follow">
          <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface px-4">
            {readers.data!.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <Link to={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={p.display_name ?? p.username} url={p.avatar_url} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.display_name ?? p.username}</span>
                    <span className="block truncate text-sm text-stone-500">@{p.username}</span>
                  </span>
                </Link>
                <FollowButton userId={p.id} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}
