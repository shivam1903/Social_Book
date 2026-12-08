import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ShelfStatus } from '@/types/app'

export const SHELF_LABELS: Record<ShelfStatus, string> = {
  want: 'Want to read',
  reading: 'Reading',
  read: 'Read',
  paused: 'Paused',
  dnf: 'Did not finish',
}

/** The three main shelves, shown as buttons. */
export const MAIN_SHELVES: ShelfStatus[] = ['want', 'reading', 'read']

export function ShelfButtons({
  value,
  onChange,
}: {
  value: ShelfStatus | null
  onChange: (s: ShelfStatus) => void
}) {
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Shelf">
      {MAIN_SHELVES.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          className={cn(
            'flex items-center justify-center gap-1 rounded-full border px-2 py-2 text-sm font-medium',
            value === s
              ? 'border-brand-600 bg-brand-600 text-on-primary'
              : 'border-stone-300 bg-surface text-stone-700',
          )}
        >
          {value === s && <Check className="size-4" aria-hidden />}
          {SHELF_LABELS[s]}
        </button>
      ))}
    </div>
  )
}
