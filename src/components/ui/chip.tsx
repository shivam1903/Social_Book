import { cn } from '@/lib/utils'

export function Chip({
  label,
  selected,
  onToggle,
}: {
  label: string
  selected: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        'rounded-full border px-3 py-1.5 text-sm transition-colors',
        selected
          ? 'border-brand-600 bg-brand-600 text-on-primary'
          : 'border-stone-300 bg-surface text-stone-700 hover:border-brand-500',
      )}
    >
      {label}
    </button>
  )
}
