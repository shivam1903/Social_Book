import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'

const label = (v: number) => `${v} star${v === 1 ? '' : 's'}`

/** Five stars that also take halves: tap the left half of a star for a half. */
export function StarRating({
  value,
  onChange,
  size = 'md',
}: {
  value: number | null
  onChange?: (v: number | null) => void
  size?: 'sm' | 'md'
}) {
  const cls = size === 'sm' ? 'size-4' : 'size-7'
  const v = value ?? 0
  return (
    <div
      className="flex gap-0.5"
      role={onChange ? 'radiogroup' : 'img'}
      aria-label={onChange ? 'Rating' : value ? `Rated ${value} out of 5` : 'Not rated'}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = v >= n ? 1 : v >= n - 0.5 ? 0.5 : 0
        return (
          <span key={n} className="relative inline-flex">
            <Star className={cn(cls, 'text-stone-300')} aria-hidden />
            {fill > 0 && (
              <span
                className="absolute inset-y-0 left-0 overflow-hidden"
                style={{ width: fill === 1 ? '100%' : '50%' }}
                aria-hidden
              >
                <Star className={cn(cls, 'fill-amber-400 text-amber-400')} />
              </span>
            )}
            {onChange &&
              [n - 0.5, n].map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={value === r}
                  aria-label={label(r)}
                  onClick={() => onChange(value === r ? null : r)}
                  className={cn('absolute inset-y-0 w-1/2', r === n ? 'right-0' : 'left-0')}
                />
              ))}
          </span>
        )
      })}
    </div>
  )
}
