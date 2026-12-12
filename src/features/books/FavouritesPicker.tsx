import { Check, Plus } from 'lucide-react'
import { useRemoveFromShelf, useSetShelf, useShelf } from './api'
import { BookSearch } from './BookSearch'
import { BookCover } from './BookCover'

export const MIN_FAVS = 0
export const MAX_FAVS = 5

/** Onboarding step 3: pick favourites; each is saved as Read, 5 stars, source onboarding. */
export function FavouritesPicker() {
  const { data = [] } = useShelf()
  const setShelf = useSetShelf()
  const remove = useRemoveFromShelf()
  const favs = data.filter((i) => i.favourite)
  const favIds = new Set(favs.map((f) => f.book_id))

  return (
    <div className="flex flex-col gap-4">
      {favs.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto" aria-label="Your favourites">
          {favs.map((f) => (
            <li key={f.book_id} className="w-16 shrink-0">
              <button
                type="button"
                onClick={() => remove.mutate(f.book_id)}
                aria-label={`Remove ${f.book.title}`}
              >
                <BookCover book={f.book} className="w-16" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-stone-600">
        {favs.length} of up to {MAX_FAVS} picked (optional)
      </p>
      <BookSearch
        autoFocus
        renderAction={(b) =>
          favIds.has(b.id) ? (
            <Check className="size-6 text-brand-600" aria-label="Picked" />
          ) : (
            <button
              type="button"
              aria-label={`Add ${b.title} to favourites`}
              disabled={favs.length >= MAX_FAVS}
              onClick={() =>
                setShelf.mutate({
                  bookId: b.id,
                  status: 'read',
                  rating: 5,
                  source: 'onboarding',
                  favourite: true,
                })
              }
              className="rounded-full border border-stone-300 p-1.5 disabled:opacity-40"
            >
              <Plus className="size-5" aria-hidden />
            </button>
          )
        }
      />
    </div>
  )
}

export function useFavouriteCount() {
  const { data = [] } = useShelf()
  return data.filter((i) => i.favourite).length
}
