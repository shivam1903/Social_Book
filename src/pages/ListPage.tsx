import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { BookCover } from '@/features/books/BookCover'
import { VISIBILITY } from '@/features/books/ShelfMenu'
import {
  useDeleteList,
  useList,
  useMoveListBook,
  useToggleListBook,
  useUpdateList,
} from '@/features/lists/api'
import { cn } from '@/lib/utils'

export function ListPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { data: list, isPending } = useList(id)
  const update = useUpdateList()
  const remove = useToggleListBook()
  const move = useMoveListBook()
  const del = useDeleteList()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [confirming, setConfirming] = useState(false)

  if (isPending) return <p className="text-stone-500">{copy.loading.book}</p>
  if (!list) return <p>{copy.empty.book}</p>
  const mine = list.user_id === session?.user.id
  const order = list.items.map((i) => i.book.id)
  const shift = (from: number, to: number) => {
    const next = [...order]
    ;[next[from], next[to]] = [next[to], next[from]]
    move.mutate({ listId: list.id, order: next })
  }

  return (
    <article className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="-ml-1 flex items-center gap-1 self-start text-sm text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back
      </button>

      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            update.mutate(
              { id: list.id, name: name.trim(), description: about.trim() || null },
              { onSuccess: () => setEditing(false) },
            )
          }}
        >
          <Input
            aria-label="List name"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <textarea
            aria-label="What this list is about"
            value={about}
            maxLength={500}
            rows={2}
            onChange={(e) => setAbout(e.target.value)}
            placeholder="What ties these books together? (optional)"
            className="rounded-xl border border-stone-300 bg-surface px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!name.trim() || update.isPending}>
              Save
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[1.9rem] leading-tight font-extrabold">{list.name}</h1>
            <p className="mt-1 text-sm text-stone-500">
              {list.items.length} {list.items.length === 1 ? 'book' : 'books'}
              {!mine && (
                <>
                  {', by '}
                  <Link to={`/u/${list.owner.username}`} className="font-semibold text-stone-700">
                    {list.owner.display_name ?? list.owner.username}
                  </Link>
                </>
              )}
            </p>
            {list.description && <p className="mt-2 text-stone-700">{list.description}</p>}
          </div>
          {mine && (
            <Button
              size="sm"
              variant="outline"
              aria-label="Edit list"
              onClick={() => {
                setName(list.name)
                setAbout(list.description ?? '')
                setEditing(true)
              }}
            >
              <Pencil className="size-4" aria-hidden /> Edit
            </Button>
          )}
        </div>
      )}

      {mine && (
        <div
          role="radiogroup"
          aria-label="Who can see this list"
          className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm"
        >
          {VISIBILITY.map((v) => (
            <button
              key={v.value}
              type="button"
              role="radio"
              aria-checked={list.visibility === v.value}
              onClick={() => update.mutate({ id: list.id, visibility: v.value })}
              className={cn(
                'flex items-center justify-center gap-1 rounded-full py-1.5',
                list.visibility === v.value ? 'bg-surface font-semibold shadow-sm' : 'text-stone-600',
              )}
            >
              <v.icon className="size-3.5" aria-hidden /> {v.label}
            </button>
          ))}
        </div>
      )}

      {list.items.length === 0 ? (
        <EmptyState title="Nothing on it yet">
          {mine ? copy.lists.emptyList : copy.lists.theirEmpty}
        </EmptyState>
      ) : (
        <ol className="flex flex-col gap-2" aria-label="Books on this list">
          {list.items.map(({ book }, i) => (
            <li
              key={book.id}
              className="flex items-center gap-3 rounded-[var(--radius-card)] border border-stone-200 bg-surface p-2.5"
            >
              <span className="font-book w-6 shrink-0 text-center text-lg font-extrabold text-stone-400">
                {i + 1}
              </span>
              <Link to={`/book/${book.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <BookCover book={book} className="w-11 shrink-0" />
                <span className="min-w-0">
                  <span className="font-book block truncate font-bold">{book.title}</span>
                  <span className="block truncate text-sm text-stone-500">{book.authors.join(', ')}</span>
                </span>
              </Link>
              {mine && (
                <span className="flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-label={`Move ${book.title} up`}
                    disabled={i === 0 || move.isPending}
                    onClick={() => shift(i, i - 1)}
                    className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100 disabled:opacity-30"
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${book.title} down`}
                    disabled={i === list.items.length - 1 || move.isPending}
                    onClick={() => shift(i, i + 1)}
                    className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100 disabled:opacity-30"
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Take ${book.title} off this list`}
                    onClick={() => remove.mutate({ listId: list.id, bookId: book.id, on: false })}
                    className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {mine &&
        (confirming ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-stone-600">Delete this list? The books stay on your shelves.</span>
            <Button
              size="sm"
              className="bg-red-700 hover:bg-red-800"
              disabled={del.isPending}
              onClick={() => del.mutate(list.id, { onSuccess: () => navigate('/lists', { replace: true }) })}
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex items-center gap-2 self-start rounded-full px-2 py-1 text-sm font-medium text-red-700"
          >
            <Trash2 className="size-4" aria-hidden /> Delete list
          </button>
        ))}
    </article>
  )
}
