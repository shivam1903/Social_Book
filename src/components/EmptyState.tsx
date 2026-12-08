import type { ReactNode } from 'react'

/**
 * An empty shelf, drawn: a lone tilted book, a dashed spot where the next one goes, and a
 * "so empty" sticker. Title in Fraunces, one helpful line, then the actions.
 */
export function EmptyState({
  title,
  children,
  actions,
  sticker = 'so empty',
}: {
  title: string
  children?: ReactNode
  actions?: ReactNode
  sticker?: string
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center" data-testid="empty-state">
      <div aria-hidden className="relative h-28 w-44">
        <span className="absolute bottom-3 left-6 h-24 w-16 -rotate-12 rounded-md bg-marker shadow-md">
          <span className="absolute inset-y-0 left-0 w-1.5 rounded-l-md bg-ink/15" />
          <span className="absolute inset-x-2 top-3 h-1.5 rounded bg-ink/20" />
          <span className="absolute inset-x-3 top-6 h-1 rounded bg-ink/15" />
        </span>
        <span className="absolute bottom-3 right-6 h-20 w-14 rounded-md border-2 border-dashed border-stone-300" />
        <span className="absolute -right-1 top-1 rotate-6 rounded-full bg-lime px-2.5 py-0.5 text-xs font-extrabold text-ink">
          {sticker}
        </span>
        <span className="absolute inset-x-0 bottom-2 h-1.5 rounded-full bg-stone-300" />
      </div>
      <p className="font-book max-w-xs text-xl leading-tight font-extrabold">{title}</p>
      {children && <div className="max-w-xs text-sm text-stone-500">{children}</div>}
      {actions && <div className="mt-1 flex w-full max-w-xs flex-col gap-2">{actions}</div>}
    </div>
  )
}
