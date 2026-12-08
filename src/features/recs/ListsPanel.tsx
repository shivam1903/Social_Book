import { Check, Clock, Sparkles, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { GENRES, MOODS } from '@/features/profile/taste'
import { cn } from '@/lib/utils'
import { listHref, MAX_PICKS, useRecentAsks, type ListQuery } from './lists'
import { copy } from '@/copy'

const EXAMPLES = [
  'Something cosy for a rainy weekend',
  'Another twisty thriller like Gone Girl',
  'Short and hopeful, for a long flight',
]

const PICKS_KEY = 'for-you-list-picks'

function loadPicks(): ListQuery {
  try {
    const p = JSON.parse(sessionStorage.getItem(PICKS_KEY) ?? 'null') as ListQuery | null
    if (p && Array.isArray(p.genres) && Array.isArray(p.moods)) return { ...p, ask: p.ask ?? '' }
  } catch {
    // ignore a damaged value
  }
  return { genres: [], moods: [], ask: '' }
}

const toggle = (list: string[], item: string) =>
  list.includes(item) ? list.filter((x) => x !== item) : list.length < MAX_PICKS ? [...list, item] : list

/**
 * The Lists tab of For you. Pick up to three moods and three genres, add your own words if
 * you like, then make one list that fits them all.
 */
export function ListsPanel() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { data: recent = [] } = useRecentAsks()
  // Coming back from a list keeps what you picked, so you can tweak it.
  const [last] = useState(loadPicks)
  const [text, setText] = useState(last.ask)
  const [moods, setMoods] = useState<string[]>(last.moods)
  const [genres, setGenres] = useState<string[]>(last.genres)
  const mine = (profile?.genres ?? []).filter((g) => (GENRES as readonly string[]).includes(g))
  const others = GENRES.filter((g) => !mine.includes(g))
  const ready = moods.length > 0 || genres.length > 0 || text.trim().length >= 3

  function make(e?: FormEvent) {
    e?.preventDefault()
    if (!ready) return
    sessionStorage.setItem(PICKS_KEY, JSON.stringify({ genres, moods, ask: text }))
    navigate(listHref({ genres, moods, ask: text }))
  }

  const summary = [moods.join(', '), genres.join(', '), text.trim() && `“${text.trim()}”`]
    .filter(Boolean)
    .join(' + ')

  return (
    <form onSubmit={make} className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
        <label htmlFor="mood-ask" className="font-book text-lg font-semibold leading-snug">
          What are you in the mood for?
        </label>
        <input
          id="mood-ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder="A book like…, something light… (optional)"
          className="h-11 w-full rounded-xl border border-stone-300 bg-surface px-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <ul className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <button
                type="button"
                onClick={() => setText(ex)}
                className="block rounded-full bg-surface px-2.5 py-1 text-xs text-stone-600 hover:text-brand-700"
              >
                {ex}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-sm text-stone-600">
          Add moods and genres below to narrow it down. Pick up to {MAX_PICKS} of each.
        </p>
        <p className="flex items-center gap-1.5 text-xs text-stone-500">
          <Sparkles className="size-3.5" aria-hidden /> Gemini picks from books close to your taste. Your logs
          and notes are never sent.
        </p>
      </div>

      <ChipSection title="Moods" items={MOODS} picked={moods} onToggle={(m) => setMoods(toggle(moods, m))} />
      {mine.length > 0 && (
        <ChipSection
          title="Your genres"
          items={mine}
          picked={genres}
          onToggle={(g) => setGenres(toggle(genres, g))}
        />
      )}
      <ChipSection
        title={mine.length ? 'More genres' : 'Genres'}
        items={others}
        picked={genres}
        onToggle={(g) => setGenres(toggle(genres, g))}
      />

      {recent.length > 0 && (
        <section aria-labelledby="recent-asks" className="flex flex-col gap-2">
          <h2 id="recent-asks" className="text-lg font-extrabold">
            Your recent lists
          </h2>
          <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
            {recent.map((r) => (
              <li key={r.key}>
                <Link
                  to={listHref(r.request ?? ({ ask: r.prompt ?? '' } as Partial<ListQuery>))}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <Clock className="size-4 shrink-0 text-stone-400" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="font-book block truncate font-semibold">{r.title}</span>
                    <span className="block truncate text-sm text-stone-500">
                      {describe(r.request, r.prompt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The action stays in reach while you pick. */}
      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 px-4 desk:bottom-6">
        <div className="mx-auto flex max-w-lg items-center gap-2 rounded-2xl border border-stone-200 bg-surface p-2 shadow-lg">
          <p className="min-w-0 flex-1 truncate px-2 text-sm text-stone-600" aria-live="polite">
            {summary || copy.hints.listsPick}
          </p>
          {ready && (
            <button
              type="button"
              aria-label="Clear picks"
              onClick={() => {
                setMoods([])
                setGenres([])
                setText('')
              }}
              className="rounded-full p-2 text-stone-500 hover:bg-stone-100"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="submit"
            disabled={!ready}
            className="shrink-0 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-40"
          >
            Make my list
          </button>
        </div>
      </div>
    </form>
  )
}

function describe(request: ListQuery | null, prompt: string | null): string {
  if (!request) return prompt ? `“${prompt}”` : ''
  return [...request.moods, ...request.genres, request.ask && `“${request.ask}”`].filter(Boolean).join(', ')
}

function ChipSection({
  title,
  items,
  picked,
  onToggle,
}: {
  title: string
  items: readonly string[]
  picked: string[]
  onToggle: (item: string) => void
}) {
  const full = picked.length >= MAX_PICKS
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-lg font-extrabold">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => {
          const on = picked.includes(i)
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => onToggle(i)}
                className={cn(
                  'flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40',
                  on
                    ? 'border-brand-600 bg-brand-600 text-on-primary'
                    : 'border-stone-300 bg-surface text-stone-700 hover:border-brand-500 hover:text-brand-700',
                )}
              >
                {on && <Check className="size-3.5" aria-hidden />}
                {i}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
