import { Link } from 'react-router'
import type { ProfileStats } from './api'

/** "3 followers · 5 following", each opening its list. */
export function FollowCounts({ base, stats }: { base: string; stats: ProfileStats | undefined }) {
  const n = (v: number | undefined) => <span className="font-semibold text-stone-800">{v ?? 0}</span>
  return (
    <p className="flex gap-3 text-sm text-stone-500">
      <Link to={`${base}/followers`} className="hover:underline">
        {n(stats?.followers)} {stats?.followers === 1 ? 'follower' : 'followers'}
      </Link>
      <Link to={`${base}/following`} className="hover:underline">
        {n(stats?.following)} following
      </Link>
    </p>
  )
}
