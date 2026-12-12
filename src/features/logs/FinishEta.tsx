import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { useRecentLogs } from './api'
import { daysToFinish } from './bookmark'
import { localDateString } from './heatmapData'

/** "About 6 days to finish at your pace", or nothing when we can't tell. */
export function FinishEta({
  bookId,
  bookmark,
  pageCount,
  className,
}: {
  bookId: string
  bookmark: number | null | undefined
  pageCount: number | null | undefined
  className?: string
}) {
  const { profile } = useAuth()
  const { data: logs = [] } = useRecentLogs()
  const today = localDateString(
    new Date(),
    profile?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const days = daysToFinish({ bookId, bookmark, pageCount, logs, today })
  if (days === null) return null
  return (
    <p className={className ?? 'text-xs text-stone-600'} data-testid="finish-eta">
      {copy.bookmark.eta(days)}
    </p>
  )
}
