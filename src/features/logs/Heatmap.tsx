import { cn } from '@/lib/utils'
import { buildHeatmap, heatLevel, localDateString } from './heatmapData'
import type { ReadingLog } from '@/types/app'

const LEVEL = ['bg-stone-200', 'bg-brand-100', 'bg-orange-300', 'bg-brand-500', 'bg-brand-700']

export function Heatmap({ logs, timeZone }: { logs: ReadingLog[]; timeZone: string }) {
  const today = localDateString(new Date(), timeZone)
  const cols = buildHeatmap(logs, today)
  return (
    <div className="flex gap-1" role="img" aria-label="Reading activity for the last 12 weeks">
      {cols.map((col, i) => (
        <div key={i} className="flex flex-col gap-1">
          {col.map((c) => (
            <span
              key={c.date}
              title={`${c.date}: ${c.amount}`}
              className={cn(
                'size-3.5 rounded-[3px]',
                c.future ? 'bg-transparent' : LEVEL[heatLevel(c.amount)],
              )}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
