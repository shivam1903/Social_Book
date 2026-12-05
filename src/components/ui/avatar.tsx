import { useState } from 'react'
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
  const [failed, setFailed] = useState(false)
  const initial = (name ?? '?').trim().charAt(0).toUpperCase()
  // Google profile photos refuse requests that carry a referrer; fall back to the initial if a photo fails.
  return url && !failed ? (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('size-10 rounded-full object-cover', className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'font-book flex size-10 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700',
        className,
      )}
    >
      {initial}
    </span>
  )
}
