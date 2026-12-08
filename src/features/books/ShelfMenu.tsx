import {
  BookCheck,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  CircleSlash,
  Globe,
  Lock,
  Pause,
  Trash2,
  Users,
  X,
  ListPlus,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { ShelfStatus, Visibility } from '@/types/app'
import { SHELF_LABELS } from './ShelfButtons'

const ICON: Record<ShelfStatus, typeof BookOpen> = {
  want: BookMarked,
  reading: BookOpen,
  read: BookCheck,
  paused: Pause,
  dnf: CircleSlash,
}
const HINT: Record<ShelfStatus, string> = {
  want: 'On your list for later',
  reading: 'Reading it now',
  read: 'Finished it',
  paused: 'Put it down for now, coming back later',
  dnf: 'Stopped and won’t finish. We’ll show you fewer books like it',
}
const ORDER: ShelfStatus[] = ['want', 'reading', 'read', 'paused', 'dnf']

export const VISIBILITY: { value: Visibility; label: string; hint: string; icon: typeof Globe }[] = [
  { value: 'public', label: 'Everyone', hint: 'Any reader who opens your profile', icon: Globe },
  { value: 'followers', label: 'Followers', hint: 'People who follow you', icon: Users },
  { value: 'private', label: 'Only me', hint: 'Still shapes your For you picks', icon: Lock },
]

/**
 * One pill shows the book's shelf; tapping it opens a menu with every shelf (including Paused
 * and Did not finish), who can see the book, and Remove.
 */
export function ShelfMenu({
  status,
  visibility,
  onStatus,
  onVisibility,
  onRemove,
  onAddToList,
}: {
  status: ShelfStatus | null
  visibility: Visibility
  onStatus: (s: ShelfStatus) => void
  onVisibility: (v: Visibility) => void
  onRemove: () => void
  onAddToList?: () => void
}) {
  const [open, setOpen] = useState(false)
  const Icon = status ? ICON[status] : BookMarked
  return (
    <>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => (status ? setOpen(true) : onStatus('want'))}
          className={cn(
            'flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 font-medium',
            status === 'read'
              ? 'bg-brand-600 text-on-primary'
              : status
                ? 'border border-brand-600 bg-brand-50 text-brand-800'
                : 'bg-brand-600 text-on-primary',
          )}
        >
          {status === 'read' ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Icon className="size-4" aria-hidden />
          )}
          {status ? SHELF_LABELS[status] : 'Want to read'}
        </button>
        <button
          type="button"
          aria-label="Shelf options"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="flex items-center justify-center rounded-full border border-stone-300 bg-surface px-3"
        >
          <ChevronDown className="size-4" aria-hidden />
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/30" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-label="Shelf options"
            className="mx-auto flex max-h-[85vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-3xl bg-surface p-4 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold">Your shelf</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <ul className="flex flex-col gap-1" role="radiogroup" aria-label="Shelf">
              {ORDER.map((s) => {
                const I = ICON[s]
                return (
                  <li key={s}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={status === s}
                      onClick={() => {
                        onStatus(s)
                        setOpen(false)
                      }}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left',
                        status === s ? 'bg-brand-50' : 'hover:bg-stone-50',
                      )}
                    >
                      <I className="size-5 shrink-0 text-brand-700" aria-hidden />
                      <span className="flex-1">
                        <span className="block font-medium">{SHELF_LABELS[s]}</span>
                        <span className="block text-xs text-stone-500">{HINT[s]}</span>
                      </span>
                      {status === s && <Check className="size-4 text-brand-700" aria-hidden />}
                    </button>
                  </li>
                )
              })}
            </ul>

            {onAddToList && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onAddToList()
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-left font-medium hover:bg-stone-50"
              >
                <ListPlus className="size-5 shrink-0 text-brand-700" aria-hidden /> Add to a list
              </button>
            )}

            {status && (
              <>
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-semibold">Who can see this book</h3>
                  <div
                    role="radiogroup"
                    aria-label="Who can see this book"
                    className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm"
                  >
                    {VISIBILITY.map((v) => (
                      <button
                        key={v.value}
                        type="button"
                        role="radio"
                        aria-checked={visibility === v.value}
                        onClick={() => onVisibility(v.value)}
                        className={cn(
                          'flex items-center justify-center gap-1 rounded-full py-1.5',
                          visibility === v.value ? 'bg-surface font-semibold shadow-sm' : 'text-stone-600',
                        )}
                      >
                        <v.icon className="size-3.5" aria-hidden /> {v.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-stone-500">
                    {VISIBILITY.find((v) => v.value === visibility)?.hint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRemove()
                    setOpen(false)
                  }}
                  className="flex items-center gap-2 self-start rounded-full px-2 py-1 text-sm font-medium text-red-700"
                >
                  <Trash2 className="size-4" aria-hidden /> Remove from your shelves
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
