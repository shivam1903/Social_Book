import { UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { FeedList } from '@/features/feed/FeedList'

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
        empty={
          <div className="rounded-2xl bg-white p-6 text-center text-stone-600 shadow-sm">
            <p>Your feed is empty.</p>
            <p className="mt-1 text-sm">
              <Link to="/people" className="font-medium text-brand-600">
                Follow friends
              </Link>{' '}
              or{' '}
              <Link to="/log" className="font-medium text-brand-600">
                log some reading
              </Link>
              .
            </p>
          </div>
        }
      />
    </section>
  )
}
