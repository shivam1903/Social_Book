import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Check, Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { ShelfItem } from '@/types/app'
import { useSetShelf } from './api'
import { normaliseReadWhen, ReadWhenPicker } from './ReadWhenPicker'
import { readWhenColumns, readWhenLabel, readWhenOf, validateReadWhen } from './readWhen'
import { copy } from '@/copy'

/** "Read Mar 2024 · Change": when a read book was read, editable. */
export function ReadDates({ entry }: { entry: ShelfItem }) {
  const setShelf = useSetShelf()
  const [editing, setEditing] = useState(false)
  const [when, setWhen] = useState(() => readWhenOf(entry))
  const label = readWhenLabel(entry) ?? 'Date not set'
  const effective = normaliseReadWhen(when)

  if (!editing)
    return (
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5 text-stone-600">
          <CalendarDays className="size-4" aria-hidden /> {label}
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setWhen(readWhenOf(entry))
            setEditing(true)
          }}
        >
          Change
        </Button>
      </div>
    )
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-surface p-4">
      <ReadWhenPicker value={when} onChange={setWhen} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={validateReadWhen(effective) !== null || setShelf.isPending}
          onClick={() =>
            setShelf.mutate(
              { bookId: entry.book_id, ...readWhenColumns(effective) },
              { onSuccess: () => setEditing(false) },
            )
          }
        >
          Save
        </Button>
      </div>
    </div>
  )
}

const MAX = 4000

/** Optional written review, private until shared to the feed. */
export function ReviewBox({ entry }: { entry: ShelfItem }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const setShelf = useSetShelf()
  const [text, setText] = useState(entry.review ?? '')
  const [saved, setSaved] = useState(false)
  const [shared, setShared] = useState(false)
  useEffect(() => setText(entry.review ?? ''), [entry.review])
  // Arriving from "Review" links (/book/:id#review): jump to the box.
  useEffect(() => {
    if (window.location.hash !== '#review') return
    const el = document.getElementById('review-text')
    el?.scrollIntoView({ block: 'center' })
    el?.focus({ preventScroll: true })
  }, [])

  const share = useMutation({
    mutationFn: async () => {
      const { error } = await supabase!.from('posts').insert({
        user_id: session!.user.id,
        kind: 'finished',
        book_id: entry.book_id,
        caption: (entry.review ?? text).trim().slice(0, 500),
        rating: entry.rating,
      })
      if (error) throw error
      await setShelf.mutateAsync({ bookId: entry.book_id, review_shared: true })
    },
    onSuccess: () => {
      setShared(true)
      qc.invalidateQueries({ queryKey: ['feed'] })
      qc.invalidateQueries({ queryKey: ['book-reviews', entry.book_id] })
    },
  })
  const unshare = () =>
    setShelf.mutate(
      { bookId: entry.book_id, review_shared: false },
      { onSuccess: () => qc.invalidateQueries({ queryKey: ['book-reviews', entry.book_id] }) },
    )

  const dirty = text.trim() !== (entry.review ?? '').trim()
  return (
    <section id="review" className="flex scroll-mt-4 flex-col gap-2">
      <label htmlFor="review-text" className="font-medium">
        Your review <span className="font-normal text-stone-500">(optional)</span>
      </label>
      <textarea
        id="review-text"
        rows={4}
        maxLength={MAX}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setSaved(false)
        }}
        placeholder="What did you enjoy? A favourite part, a character, a line that stayed with you…"
        className="w-full rounded-xl border border-stone-300 bg-surface p-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-stone-500">
          {entry.review_shared ? (
            <>
              {copy.hints.reviewShared}{' '}
              <button type="button" onClick={unshare} className="font-semibold text-brand-700">
                Make private
              </button>
            </>
          ) : (
            copy.hints.reviewPrivate
          )}
        </span>
        <div className="flex gap-2">
          {entry.review && !dirty && entry.status === 'read' && (!entry.review_shared || shared) && (
            <Button
              size="sm"
              variant="outline"
              disabled={share.isPending || shared}
              onClick={() => share.mutate()}
            >
              {shared ? <Check className="size-4" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
              {shared ? 'Shared' : 'Share to feed'}
            </Button>
          )}
          <Button
            size="sm"
            disabled={!dirty || setShelf.isPending}
            onClick={() =>
              setShelf.mutate(
                { bookId: entry.book_id, review: text.trim() || null },
                { onSuccess: () => setSaved(true) },
              )
            }
          >
            {saved && !dirty ? 'Saved' : 'Save review'}
          </Button>
        </div>
      </div>
    </section>
  )
}
