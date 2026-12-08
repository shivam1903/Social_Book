import { Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useCreateList, useLists, useListsWithBook, useToggleListBook } from './api'

/** A bottom sheet: tick the lists this book belongs on, or start a new one with it. */
export function ListPicker({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const { data: lists = [], isPending } = useLists()
  const { data: holding = new Set<string>() } = useListsWithBook(bookId)
  const toggle = useToggleListBook()
  const create = useCreateList()
  const [name, setName] = useState('')

  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/30 mid:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Add to a list"
        className="mx-auto flex max-h-[85vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-3xl bg-surface p-4 pb-8 mid:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold">{copy.lists.pickerTitle}</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {!isPending && lists.length === 0 && (
          <p className="text-sm text-stone-500">{copy.lists.pickerEmpty}</p>
        )}
        <ul className="flex flex-col gap-1">
          {lists.map((l) => {
            const on = holding.has(l.id)
            return (
              <li key={l.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ listId: l.id, bookId, on: !on })}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-stone-50"
                >
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-md border ${on ? 'border-brand-600 bg-brand-600 text-on-primary' : 'border-stone-300'}`}
                    aria-hidden
                  >
                    {on && <Check className="size-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{l.name}</span>
                    <span className="block text-xs text-stone-500">
                      {l.count} {l.count === 1 ? 'book' : 'books'}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) create.mutate({ name, bookId }, { onSuccess: () => setName('') })
          }}
        >
          <Input
            aria-label="New list name"
            placeholder={copy.lists.namePlaceholder}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            className="flex-1"
          />
          <Button type="submit" disabled={!name.trim() || create.isPending}>
            <Plus className="size-4" aria-hidden /> New list
          </Button>
        </form>
        {(toggle.error || create.error) && (
          <p role="alert" className="text-sm text-red-700">
            {copy.errors.generic}
          </p>
        )}
        <Link to="/lists" className="self-start text-sm font-semibold text-brand-700" onClick={onClose}>
          See all your lists
        </Link>
      </div>
    </div>
  )
}
