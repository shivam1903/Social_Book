import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'
import { MOODS } from '@/features/profile/taste'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Kind = 'mood' | 'tag'
type Count = { kind: Kind; label: string; readers: number }

export const MAX_MOODS = 3
const MAX_TAGS = 8

/** Lower-case, single spaces, no leading #: "#Found Family " becomes "found family". */
export function normaliseTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 30)
}

function useTagData(bookId: string) {
  const { session } = useAuth()
  const uid = session?.user.id
  const counts = useQuery({
    queryKey: ['book-tag-counts', bookId],
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('book_tag_counts', { p_book: bookId })
      if (error) throw error
      return data as Count[]
    },
  })
  const mine = useQuery({
    queryKey: ['book-tags-mine', uid, bookId],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('book_tags')
        .select('kind,label')
        .eq('user_id', uid!)
        .eq('book_id', bookId)
      if (error) throw error
      return data as { kind: Kind; label: string }[]
    },
  })
  return { counts: counts.data ?? [], mine: mine.data ?? [] }
}

/** Moods and tags readers gave this book, with totals. Readers who have it can add theirs. */
export function BookTags({ bookId, canTag }: { bookId: string; canTag: boolean }) {
  const { session } = useAuth()
  const uid = session?.user.id
  const queryClient = useQueryClient()
  const { counts, mine } = useTagData(bookId)
  const [draft, setDraft] = useState('')
  const has = (kind: Kind, label: string) => mine.some((m) => m.kind === kind && m.label === label)
  const myMoods = mine.filter((m) => m.kind === 'mood').length
  const myTags = mine.filter((m) => m.kind === 'tag').length

  const toggle = useMutation({
    mutationFn: async ({ kind, label, on }: { kind: Kind; label: string; on: boolean }) => {
      const q = on
        ? supabase!.from('book_tags').insert({ user_id: uid!, book_id: bookId, kind, label })
        : supabase!
            .from('book_tags')
            .delete()
            .eq('user_id', uid!)
            .eq('book_id', bookId)
            .eq('kind', kind)
            .eq('label', label)
      const { error } = await q
      if (error) throw error
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['book-tag-counts', bookId] })
      void queryClient.invalidateQueries({ queryKey: ['book-tags-mine', uid, bookId] })
    },
  })

  const total = (kind: Kind, label: string) =>
    counts.find((c) => c.kind === kind && c.label === label)?.readers ?? 0
  const moods = canTag
    ? [...MOODS].sort((a, b) => total('mood', b) - total('mood', a))
    : counts.filter((c) => c.kind === 'mood').map((c) => c.label)
  const tags = counts.filter((c) => c.kind === 'tag')
  for (const m of mine)
    if (m.kind === 'tag' && !tags.some((t) => t.label === m.label)) tags.push({ ...m, readers: 1 })

  if (!canTag && counts.length === 0) return null

  const chip = (kind: Kind, label: string, n: number, full: boolean) => {
    const on = has(kind, label)
    const shown = kind === 'tag' ? `#${label}` : label
    if (!canTag)
      return (
        <li key={label} className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-700">
          {shown} {n > 0 && <span className="font-semibold text-stone-500">{n}</span>}
        </li>
      )
    return (
      <li key={label}>
        <button
          type="button"
          aria-pressed={on}
          aria-label={`${shown}, ${n} ${n === 1 ? 'reader' : 'readers'}`}
          disabled={toggle.isPending || (!on && full)}
          onClick={() => toggle.mutate({ kind, label, on: !on })}
          className={cn(
            'rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-50',
            on
              ? 'border-brand-600 bg-brand-600 text-on-primary'
              : 'border-stone-300 bg-surface text-stone-700 hover:border-brand-500',
          )}
        >
          {shown}{' '}
          {n > 0 && <span className={on ? 'font-semibold' : 'font-semibold text-stone-500'}>{n}</span>}
        </button>
      </li>
    )
  }

  return (
    <section className="flex flex-col gap-2" aria-label="Moods and tags" data-testid="book-tags">
      {moods.length > 0 && (
        <>
          <h2 className="font-extrabold">{copy.book.moodsTitle}</h2>
          {canTag && <p className="-mt-1 text-xs text-stone-500">{copy.book.moodsHint(MAX_MOODS)}</p>}
          <ul className="flex flex-wrap gap-1.5">
            {moods.map((m) => chip('mood', m, total('mood', m), myMoods >= MAX_MOODS))}
          </ul>
        </>
      )}
      {(tags.length > 0 || canTag) && (
        <>
          <h2 className="mt-2 font-extrabold">{copy.book.tagsTitle}</h2>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {tags.map((t) => chip('tag', t.label, t.readers, myTags >= MAX_TAGS))}
            </ul>
          )}
          {canTag && myTags < MAX_TAGS && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const label = normaliseTag(draft)
                if (!label || has('tag', label)) return setDraft('')
                toggle.mutate({ kind: 'tag', label, on: true }, { onSuccess: () => setDraft('') })
              }}
            >
              <Input
                aria-label="Add a tag"
                placeholder="found family, slow burn…"
                value={draft}
                maxLength={31}
                onChange={(e) => setDraft(e.target.value)}
                className="h-9 flex-1 text-sm"
              />
              <button
                type="submit"
                aria-label="Add tag"
                disabled={!normaliseTag(draft) || toggle.isPending}
                className="flex size-9 items-center justify-center rounded-full border border-stone-300 text-brand-700 disabled:opacity-40"
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </form>
          )}
        </>
      )}
      {toggle.error && (
        <p role="alert" className="text-sm text-red-700">
          {copy.errors.generic}
        </p>
      )}
    </section>
  )
}
