import { cn } from '@/lib/utils'

export function Avatar({
  name,
  url,
  className,
}: {
  name: string | null | undefined
  url?: string | null
  className?: string
}) {
  const initial = (name ?? '?').trim().charAt(0).toUpperCase()
  return url ? (
    <img src={url} alt="" className={cn('size-10 rounded-full object-cover', className)} />
  ) : (
    <span
      aria-hidden
      className={cn(
        'flex size-10 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700',
        className,
      )}
    >
      {initial}
    </span>
  )
}
