import { Flame } from 'lucide-react'
import type { ProfileStats } from './api'

/** The reader's numbers, Strava-style: big figures, small labels. */
export function StatGrid({ stats }: { stats: ProfileStats | undefined }) {
  const cell = (label: string, value: number | undefined, extra?: React.ReactNode, testId?: string) => (
    <div className="flex flex-col gap-0.5 px-3 py-3">
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="flex items-center gap-1 font-book text-2xl font-semibold tabular-nums">
        {extra}
        <span data-testid={testId}>{value ?? '–'}</span>
      </dd>
    </div>
  )
  return (
    <dl className="grid grid-cols-3 divide-x divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
      {cell('Books this year', stats?.books_this_year)}
      {cell('Pages this month', stats?.pages_this_month)}
      {cell(
        'Day streak',
        stats?.current_streak,
        stats?.current_streak ? <Flame className="size-5 fill-mark-400 text-mark-400" aria-hidden /> : null,
        'current-streak',
      )}
    </dl>
  )
}
