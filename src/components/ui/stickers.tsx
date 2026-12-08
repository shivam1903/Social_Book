import { Flame } from 'lucide-react'
import { cn } from '@/lib/utils'

/** "92% match": lime with ink text, on every recommended book. */
export function MatchChip({
  fit,
  className,
  suffix = 'match',
}: {
  fit: number
  className?: string
  suffix?: string
}) {
  return (
    <span
      aria-label={`${fit}% fit`}
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full bg-lime px-2 py-0.5 text-xs font-bold text-ink',
        className,
      )}
    >
      {fit}% {suffix}
    </span>
  )
}

/** Coral flame sticker for the streak, set down at a slight angle. */
export function StreakSticker({
  days,
  className,
  label,
}: {
  days: number
  className?: string
  label?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex rotate-3 items-center gap-1 whitespace-nowrap rounded-full bg-coral px-2.5 py-1 text-sm font-extrabold text-ink shadow-sm',
        className,
      )}
    >
      <Flame className="size-4 fill-ink/20" aria-hidden />
      <span className="tabular-nums">{label ?? days}</span>
    </span>
  )
}
