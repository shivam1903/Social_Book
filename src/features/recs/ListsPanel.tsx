import { ArrowRight, Clock, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth/AuthProvider'
import { GENRES, MOODS } from '@/features/profile/taste'
import { listHref, useRecentAsks } from './lists'

const EXAMPLES = [
  'Something cosy for a rainy weekend',
  'Another twisty thriller like Gone Girl',
  'Short and hopeful, for a long flight',
]

const chip =
  'rounded-full border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 hover:border-brand-500 hover:text-brand-700'

/** The Lists tab of For you: describe a mood, or open a genre or mood list. */
export function ListsPanel() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { data: recent = [] } = useRecentAsks()
  const [text, setText] = useState('')
  const mine = (profile?.genres ?? []).filter((g) => (GENRES as readonly string[]).includes(g))
  const others = GENRES.filter((g) => !mine.includes(g))

  function ask(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (t.length >= 3) navigate(listHref({ ask: t }))
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={ask}
        className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-4"
      >
        <label htmlFor="mood-ask" className="font-book text-lg font-semibold leading-snug">
          What are you in the mood for?
        </label>
        <div className="flex gap-2">
          <input
            id="mood-ask"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder="A book like…, something light…"
            className="h-11 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <button
            type="submit"
            aria-label="Make my list"
            disabled={text.trim().length < 3}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white disabled:opacity-40"
          >
            <ArrowRight className="size-5" aria-hidden />
          </button>
        </div>
        <ul className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <Link
                to={listHref({ ask: ex })}
                className="block rounded-full bg-white px-2.5 py-1 text-xs text-stone-600 hover:text-brand-700"
              >
                {ex}
              </Link>
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-1.5 text-xs text-stone-500">
          <Sparkles className="size-3.5" aria-hidden /> Gemini picks from books close to your taste. Your logs
          and notes are never sent.
        </p>
      </form>

      {recent.length > 0 && (
        <section aria-labelledby="recent-asks" className="flex flex-col gap-2">
          <h2 id="recent-asks" className="text-lg font-semibold">
            Your recent lists
          </h2>
          <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
            {recent.map((r) => (
              <li key={r.key}>
                <Link to={listHref({ ask: r.prompt })} className="flex items-center gap-3 px-4 py-3">
                  <Clock className="size-4 shrink-0 text-stone-400" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="font-book block truncate font-semibold">{r.title}</span>
                    <span className="block truncate text-sm text-stone-500">“{r.prompt}”</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ChipSection title="Moods" items={MOODS} to={(m) => listHref({ mood: m })} />
      {mine.length > 0 && <ChipSection title="Your genres" items={mine} to={(g) => listHref({ genre: g })} />}
      <ChipSection
        title={mine.length ? 'More genres' : 'Genres'}
        items={others}
        to={(g) => listHref({ genre: g })}
      />
    </div>
  )
}

function ChipSection({
  title,
  items,
  to,
}: {
  title: string
  items: readonly string[]
  to: (item: string) => string
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i}>
            <Link to={to(i)} className={chip}>
              {i}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
