import { UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { Discover } from '@/features/feed/Discover'
import { FeedList } from '@/features/feed/FeedList'
import { copy } from '@/copy'

export function Feed() {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Feed</h1>
        <Link to="/people" className="flex items-center gap-1 text-sm font-medium text-brand-600">
          <UserPlus className="size-4" aria-hidden /> Find friends
        </Link>
      </div>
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
