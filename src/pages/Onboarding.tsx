import { BookOpen, Headphones, Tablet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { FavouritesPicker, useFavouriteCount } from '@/features/books/FavouritesPicker'
import { isUsernameAvailable, useUpdateProfile } from '@/features/profile/api'
import { normaliseUsername, validateTaste } from '@/features/profile/taste'
import { requestRecsRefresh } from '@/features/recs/api'
import { TastePicker } from '@/features/profile/TastePicker'
import { useShelf } from '@/features/books/api'
import { useSuggestedReaders } from '@/features/feed/discoverApi'
import { byShelfShown, ReaderCard, useReaderCards } from '@/features/friends/ReaderCard'
import { LibraryImporter } from '@/features/imports/LibraryImporter'
import { SocialRow } from '@/features/profile/SocialRow'
import { NETWORKS, parseHandle, type SocialKey } from '@/features/profile/socials'
import { cn } from '@/lib/utils'
import type { Profile } from '@/types/app'

const FORMATS = [
  { value: 'print', label: 'Paper and ink', icon: BookOpen },
  { value: 'ebook', label: 'On a screen', icon: Tablet },
  { value: 'audio', label: 'Through my ears', icon: Headphones },
] as const
const FREQUENCY: { value: NonNullable<Profile['reading_frequency']>; label: string }[] = [
  { value: 'daily', label: 'Every day, like breakfast' },
  { value: 'weekly', label: 'A few times a week' },
  { value: 'sometimes', label: 'When the mood strikes' },
]
const GOAL_PRESETS = [6, 12, 24, 52]
const GOAL_NOTE: Record<number, string> = {
  6: 'a cosy shelf',
  12: 'one a month',
  24: 'two a month',
  52: 'one a week, legend',
}
const STEPS = 6

export function Onboarding() {
  const { session, profile } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const navigate = useNavigate()
  // Pick up where the reader left off (the saved step is the furthest chapter opened).
  const [step, setStep] = useState(() => Math.min(Math.max(profile?.onboarding_step ?? 1, 1), STEPS))
  const [username, setUsername] = useState(profile?.username ?? '')
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '')
  const [genres, setGenres] = useState<string[]>(profile?.genres ?? [])
  const [moods, setMoods] = useState<string[]>(profile?.moods ?? [])
  const [formats, setFormats] = useState<string[]>(profile?.reading_formats ?? [])
  const [frequency, setFrequency] = useState<Profile['reading_frequency']>(profile?.reading_frequency ?? null)
  const year = new Date().getFullYear()
  const [goal, setGoal] = useState(String(profile?.yearly_goal ?? 12))
  const [socials, setSocials] = useState<Record<SocialKey, string>>({
    x_handle: profile?.x_handle ?? '',
    instagram_handle: profile?.instagram_handle ?? '',
    linkedin_handle: profile?.linkedin_handle ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const favCount = useFavouriteCount()
  const { data: shelf = [] } = useShelf()
  const booksIn = Math.max(favCount, shelf.filter((b) => b.status === 'read').length)
  const readers = useSuggestedReaders()
  const people = readers.data ?? []
  const cards = useReaderCards(step === 6 ? people.map((p) => p.id) : [])

  async function saveName(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const { value, error: formatError } = normaliseUsername(username)
    if (formatError) return setError(formatError)
    if (!(await isUsernameAvailable(value))) return setError('That username is taken. Try another.')
    try {
      await update.mutateAsync({
        username: value,
        display_name: displayName.trim() || value,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        onboarding_step: 2,
      })
      setStep(2)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.')
    }
  }

  async function saveTaste() {
    const tasteError = validateTaste(genres)
    if (tasteError) return setError(tasteError)
    setError(null)
    await update.mutateAsync({
      genres,
      moods,
      reading_formats: formats,
      reading_frequency: frequency,
      onboarding_step: 3,
    })
    setStep(3)
  }

  async function saveGoal(skip = false) {
    const n = Math.round(Number(goal))
    if (!skip && !(n >= 1 && n <= 1000)) return setError('Pick a number from 1 to 1000.')
    setError(null)
    await update.mutateAsync(
      skip
        ? { yearly_goal: null, goal_year: null, onboarding_step: 4 }
        : { yearly_goal: n, goal_year: year, onboarding_step: 4 },
    )
    setStep(4)
  }

  async function toBookshelfDone() {
    await update.mutateAsync({ onboarding_step: 5 })
    setStep(5)
  }

  async function saveSocials() {
    const parsed = Object.fromEntries(NETWORKS.map((n) => [n.key, parseHandle(n, socials[n.key]) || null]))
    await update.mutateAsync({ ...parsed, onboarding_step: 6 })
    setStep(6)
  }

  /** Ends onboarding; `skippedFrom` is the chapter where the reader skipped the rest. */
  async function finish(skippedFrom?: number) {
    await update.mutateAsync(
      skippedFrom ? { onboarded: true, onboarding_skipped_from: skippedFrom } : { onboarded: true },
    )
    void requestRecsRefresh(true)
    navigate('/', { replace: true })
  }

  const steps = [
    {
      title: 'Every reader needs a bookplate',
      sub: 'Your name goes on the inside cover. It’s how friends will find you.',
    },
    {
      title: 'What’s your reading flavour?',
      sub: 'The genres you devour, the moods you crave, and how the pages reach you.',
    },
    { title: `How many books will ${year} hold?`, sub: 'Pick a shelf to fill. No late fines if you miss.' },
    {
      title: 'Bring your bookshelf',
      sub: 'Optional. Haul your library over, or name a few books that stole your heart. They shape your first picks.',
    },
    {
      title: 'Where else do you hang out?',
      sub: 'Optional. Link your socials so readers can follow you off the page too.',
    },
    {
      title: 'Find your reading crew',
      sub: 'Follow a few readers and your feed fills up with their pages, quotes and streaks.',
    },
  ]
  const current = steps[step - 1]

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col px-5 pb-28 pt-8">
      <div className="flex items-center justify-between text-sm">
        <span className="font-book text-lg font-semibold text-brand-700">Social Book</span>
        <span className="text-stone-500">
          Chapter {step} of {STEPS}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-6 gap-1" aria-hidden>
        {steps.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 rounded-full transition-colors ${i < step ? 'bg-brand-600' : 'bg-stone-200'}`}
          />
        ))}
      </div>
      <h1 className="mt-8 text-3xl font-semibold leading-tight">{current.title}</h1>
      <p className="mt-2 text-stone-600">{current.sub}</p>

      {step === 1 && (
        <form id="name-form" onSubmit={saveName} className="mt-6 flex flex-col gap-5">
          <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-surface p-4">
            <span
              className="font-book flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-600 text-2xl font-semibold text-on-primary"
              aria-hidden
            >
              {(displayName || username || '?').trim().charAt(0).toUpperCase() || '?'}
            </span>
            <div className="min-w-0">
              <p className="font-book truncate text-lg font-semibold">{displayName.trim() || 'Your name'}</p>
              <p className="truncate text-sm text-stone-500">
                @{username.trim().toLowerCase() || 'username'}
              </p>
            </div>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Your name
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Username
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoComplete="username"
              required
            />
            <span className="font-normal text-stone-500">
              Your @handle. Letters, numbers and underscores.
            </span>
          </label>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </form>
      )}
      {step === 2 && (
        <div className="mt-6 flex flex-col gap-6">
          <TastePicker
            genres={genres}
            moods={moods}
            onChange={(n) => {
              setGenres(n.genres)
              setMoods(n.moods)
            }}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">Pages reach you</legend>
            <div className="flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={formats.includes(f.value)}
                  onClick={() =>
                    setFormats(
                      formats.includes(f.value)
                        ? formats.filter((x) => x !== f.value)
                        : [...formats, f.value],
                    )
                  }
                  className={chip(formats.includes(f.value))}
                >
                  <f.icon className="size-4" aria-hidden /> {f.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">You open a book</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How often you read">
              {FREQUENCY.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={frequency === f.value}
                  onClick={() => setFrequency(f.value)}
                  className={chip(frequency === f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </fieldset>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
      {step === 3 && (
        <div className="mt-6 flex flex-col gap-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Suggested goals">
            {GOAL_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={goal === String(n)}
                onClick={() => setGoal(String(n))}
                className={chip(goal === String(n))}
              >
                {n} books · {GOAL_NOTE[n]}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm font-medium">
            Or your own number
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-24"
              aria-label={`Books to read in ${year}`}
            />
            books in {year}
          </label>
          <p className="text-sm text-stone-500">
            We’ll track it on your profile. Change it any time, no one’s judging.
          </p>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
      {step === 4 && (
        <div className="mt-6 flex flex-col gap-6">
          <details
            className="rounded-2xl border border-brand-200 bg-brand-50 p-4"
            data-testid="onboarding-import"
          >
            <summary className="cursor-pointer font-semibold">
              Moving in from Goodreads or StoryGraph?
            </summary>
            <p className="mt-1 text-sm text-stone-600">
              Bring every box: shelves, ratings, dates and reviews (reviews stay private).
            </p>
            <div className="mt-3">
              <LibraryImporter inOnboarding />
            </div>
          </details>
          <div className="flex flex-col gap-3">
            <h2 className="font-extrabold">Or name a few books that stole your heart</h2>
            <FavouritesPicker />
          </div>
        </div>
      )}
      {step === 5 && (
        <ul className="mt-6 flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-surface">
          {NETWORKS.map((n) => (
            <SocialRow
              key={n.key}
              network={n}
              value={socials[n.key]}
              handle={parseHandle(n, socials[n.key]) || null}
              onChange={(v) => setSocials({ ...socials, [n.key]: v })}
            />
          ))}
        </ul>
      )}
      {step === 6 && (
        <ul className="mt-6 flex flex-col gap-3">
          {readers.isPending ? (
            <li className="text-stone-500">Rounding up readers…</li>
          ) : people.length ? (
            byShelfShown(people, cards.data).map((p) => (
              <ReaderCard key={p.id} person={p} stats={cards.data?.get(p.id)} />
            ))
          ) : (
            <li className="text-stone-500">
              The reading room is quiet for now. Find friends later from your feed.
            </li>
          )}
        </ul>
      )}

      {/* The next step stays in thumb reach on a phone. */}
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-paper/95 px-5 py-3 backdrop-blur">
        {/* Chapters 4 and 5 are optional: one tap skips straight to the feed. */}
        {(step === 4 || step === 5) && (
          <button
            type="button"
            onClick={() => void finish(step)}
            disabled={update.isPending}
            className="mx-auto mb-2 block text-sm font-semibold text-brand-600"
          >
            {copy.welcome.skipRest}
          </button>
        )}
        <div className="mx-auto flex max-w-lg items-center gap-3">
          {step > 1 && (
            <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={update.isPending}>
              Back
            </Button>
          )}
          {step === 1 && (
            <Button type="submit" form="name-form" className="flex-1" disabled={update.isPending}>
              Turn the page
            </Button>
          )}
          {step === 2 && (
            <Button onClick={saveTaste} className="flex-1" disabled={update.isPending}>
              Turn the page
            </Button>
          )}
          {step === 3 && (
            <>
              <Button variant="ghost" onClick={() => saveGoal(true)} disabled={update.isPending}>
                Skip
              </Button>
              <Button onClick={() => saveGoal()} className="flex-1" disabled={update.isPending}>
                Turn the page
              </Button>
            </>
          )}
          {step === 4 && (
            <Button onClick={() => void toBookshelfDone()} className="flex-1" disabled={update.isPending}>
              {booksIn === 0 ? 'Skip for now' : 'Turn the page'}
            </Button>
          )}
          {step === 5 && (
            <Button onClick={saveSocials} className="flex-1" disabled={update.isPending}>
              {NETWORKS.some((n) => socials[n.key]) ? 'Turn the page' : 'Skip for now'}
            </Button>
          )}
          {step === 6 && (
            <Button onClick={() => void finish()} className="flex-1" disabled={update.isPending}>
              Open the first page
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function chip(on: boolean) {
  return cn(
    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm',
    on ? 'border-brand-600 bg-brand-600 text-on-primary' : 'border-stone-300 bg-surface text-stone-700',
  )
}
