import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { FavouritesPicker, MIN_FAVS, useFavouriteCount } from '@/features/books/FavouritesPicker'
import { isUsernameAvailable, useUpdateProfile } from '@/features/profile/api'
import { normaliseUsername, validateTaste } from '@/features/profile/taste'
import { requestRecsRefresh } from '@/features/recs/api'
import { TastePicker } from '@/features/profile/TastePicker'

export function Onboarding() {
  const { session, profile } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [username, setUsername] = useState(profile?.username ?? '')
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '')
  const [genres, setGenres] = useState<string[]>(profile?.genres ?? [])
  const [moods, setMoods] = useState<string[]>(profile?.moods ?? [])
  const [error, setError] = useState<string | null>(null)
  const favCount = useFavouriteCount()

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
    await update.mutateAsync({ genres, moods })
    setStep(3)
  }

  async function finish() {
    await update.mutateAsync({ onboarded: true })
    void requestRecsRefresh(true)
    navigate('/', { replace: true })
  }

  const steps = [
    { title: 'Make your reader card', sub: 'This is how friends will find you.' },
    { title: 'What do you like to read?', sub: 'Pick a few genres and moods. You can change them any time.' },
    { title: 'Three books you loved', sub: 'Pick 3 to 5 favourites. They shape your first recommendations.' },
  ]
  const current = steps[step - 1]

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col px-5 pb-28 pt-8">
      <div className="flex items-center justify-between text-sm">
        <span className="font-book text-lg font-semibold text-brand-700">Social Book</span>
        <span className="text-stone-500">Step {step} of 3</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden>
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
          <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4">
            <span
              className="font-book flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-600 text-2xl font-semibold text-white"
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
            Username
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoComplete="username"
              required
            />
            <span className="font-normal text-stone-500">Letters, numbers and underscores.</span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Display name
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" />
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
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
      {step === 3 && (
        <div className="mt-6 flex flex-col gap-4">
          <FavouritesPicker />
        </div>
      )}

      {/* The next step stays in thumb reach on a phone. */}
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-paper/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          {step > 1 && (
            <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={update.isPending}>
              Back
            </Button>
          )}
          {step === 1 && (
            <Button type="submit" form="name-form" className="flex-1" disabled={update.isPending}>
              Next
            </Button>
          )}
          {step === 2 && (
            <Button onClick={saveTaste} className="flex-1" disabled={update.isPending}>
              Next
            </Button>
          )}
          {step === 3 && (
            <Button onClick={finish} className="flex-1" disabled={update.isPending || favCount < MIN_FAVS}>
              {favCount < MIN_FAVS ? `Pick ${MIN_FAVS - favCount} more` : 'Start reading'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
