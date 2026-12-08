import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import type { ShelfItem } from '@/types/app'
import { useSetShelf } from './api'

export type ReadThrough = {
  id: string
  started_on: string | null
  finished_on: string | null
}

function useReadThroughs(bookId: string) {
  const { session } = useAuth()
  const uid = session?.user.id
  return useQuery({
    queryKey: ['read-throughs', uid, bookId],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('read_throughs')
        .select('id,started_on,finished_on')
        .eq('user_id', uid!)
        .eq('book_id', bookId)
        .order('finished_on', { ascending: false, nullsFirst: false })
      if (error) throw error
      return data as ReadThrough[]
    },
  })
}

const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const fmt = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`))

export function readThroughLabel(r: ReadThrough): string {
  if (!r.finished_on) return 'Date not set'
  if (r.started_on && r.started_on !== r.finished_on) return `${fmt(r.started_on)} to ${fmt(r.finished_on)}`
  return `Finished ${fmt(r.finished_on)}`
}

/** Every time you have read this book, with a way to start again or add an older read. */
export function ReadThroughs({ entry }: { entry: ShelfItem }) {
  const { session } = useAuth()
  const uid = session?.user.id
  const queryClient = useQueryClient()
  const { data: reads = [] } = useReadThroughs(entry.book_id)
  const setShelf = useSetShelf()
  const [adding, setAdding] = useState(false)
  const [date, setDate] = useState('')
  const key = ['read-throughs', uid, entry.book_id]

  const add = useMutation({
    mutationFn: async (finished: string) => {
      const { error } = await supabase!
        .from('read_throughs')
        .insert({ user_id: uid!, book_id: entry.book_id, started_on: null, finished_on: finished })
      if (error) throw error
    },
    onSuccess: () => {
      setAdding(false)
      setDate('')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.from('read_throughs').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })

  if (reads.length === 0 && entry.status !== 'read') return null
  // The newest read of a book on the Read shelf belongs to the shelf entry; its dates change there.
  const locked = entry.status === 'read' ? reads[0]?.id : undefined
  const today = new Date().toISOString().slice(0, 10)

  return (
    <section className="flex flex-col gap-2" aria-label="Read-throughs" data-testid="read-throughs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold">{copy.book.readCount(Math.max(reads.length, 1))}</h2>
        {entry.status === 'read' && (
          <Button
            size="sm"
            variant="outline"
            disabled={setShelf.isPending}
            onClick={() =>
              setShelf.mutate({
                bookId: entry.book_id,
                status: 'reading',
                started_at: new Date().toISOString(),
                finished_at: null,
              })
            }
          >
            <RotateCcw className="size-4" aria-hidden /> {copy.book.reread}
          </Button>
        )}
      </div>
      {entry.status === 'reading' && reads.length > 0 && (
        <p className="text-sm text-stone-500">{copy.book.rereadHelper}</p>
      )}
      {reads.length > 1 || (reads.length === 1 && reads[0].id !== locked) ? (
        <ul className="flex flex-col gap-1 text-sm text-stone-600">
          {reads.map((r, i) => (
            <li key={r.id} className="flex items-center justify-between gap-2">
              <span>
                <span className="font-semibold text-stone-800">Read {reads.length - i}</span>{' '}
                {readThroughLabel(r)}
              </span>
              {r.id !== locked && (
                <button
                  type="button"
                  aria-label={`Remove read ${reads.length - i}`}
                  onClick={() => remove.mutate(r.id)}
                  className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (date) add.mutate(date)
          }}
        >
          <Input
            type="date"
            aria-label="Finished on"
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="flex-1"
          />
          <Button size="sm" type="submit" disabled={!date || add.isPending}>
            Save
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="self-start text-sm font-semibold text-brand-700"
        >
          {copy.book.addEarlier}
        </button>
      )}
    </section>
  )
}
