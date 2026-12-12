import { UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { Discover } from '@/features/feed/Discover'
import { FeedList } from '@/features/feed/FeedList'
import { FeedHeader } from '@/features/feed/FeedHeader'
import { copy } from '@/copy'
import { NowReading } from '@/components/DeskExtras'
import { useShelf } from '@/features/books/api'
import { useIsDesk } from '@/lib/useMediaQuery'

export function Feed() {
  const desk = useIsDesk()
  const { data: shelf = [] } = useShelf()
  return (
    <section className="flex flex-col gap-4">
      <FeedHeader />
      {/* Laptops show the nightstand in the side rail; phones get it here. */}
      {!desk && (
        <NowReading
          shelf={shelf}
          className="rounded-[var(--radius-card)] border border-stone-200 bg-surface p-3"
        />
      )}
      <Link
        to="/people"
        className="-mt-2 flex items-center gap-1 self-end text-sm font-semibold text-brand-600"
      >
        <UserPlus className="size-4" aria-hidden /> Find friends
      </Link>
      <FeedList
        before={<Discover compact />}
        empty={
          <div className="flex flex-col gap-6">
            <div className="rounded-2xl border border-stone-200 bg-surface p-4 text-stone-600">
              <p className="font-medium text-stone-800">{copy.empty.feed}</p>
              <p className="mt-1 text-sm">
                <Link to="/people" className="font-medium text-brand-600">
                  Follow readers
                </Link>{' '}
                or{' '}
                <Link to="/log" className="font-medium text-brand-600">
                  log today’s reading
                </Link>{' '}
                to fill these pages. Meanwhile, here’s what’s flying off the shelves.
              </p>
            </div>
            <Discover />
          </div>
        }
      />
    </section>
  )
}
