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

  return (
    <div className="mx-auto max-w-lg px-5 py-8">
      <p className="text-sm text-stone-500">Step {step} of 3</p>
      {step === 1 && (
        <form onSubmit={saveName} className="mt-2 flex flex-col gap-4">
          <h1 className="text-2xl font-bold">Pick a username</h1>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Username
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoComplete="username"
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Display name
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" />
          </label>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Button type="submit" disabled={update.isPending}>
            Next
          </Button>
        </form>
      )}
      {step === 2 && (
        <div className="mt-2 flex flex-col gap-6">
          <h1 className="text-2xl font-bold">What do you like to read?</h1>
          <TastePicker
            genres={genres}
            moods={moods}
            onChange={(n) => {
              setGenres(n.genres)
              setMoods(n.moods)
            }}
          />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Button onClick={saveTaste} disabled={update.isPending}>
            Next
          </Button>
        </div>
      )}
      {step === 3 && (
        <div className="mt-2 flex flex-col gap-4">
          <h1 className="text-2xl font-bold">Your favourite books</h1>
          <p className="text-stone-600">Pick 3 to 5 books you loved. They shape your recommendations.</p>
          <Button onClick={finish} disabled={update.isPending || favCount < MIN_FAVS}>
            {favCount < MIN_FAVS ? `Pick ${MIN_FAVS - favCount} more` : 'Start reading'}
          </Button>
          <FavouritesPicker />
        </div>
      )}
    </div>
  )
}
