import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUpdateProfile } from '@/features/profile/api'
import { requestRecsRefresh } from '@/features/recs/api'
import { validateTaste } from '@/features/profile/taste'
import { TastePicker } from '@/features/profile/TastePicker'

export function Taste() {
  const { session, profile } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const navigate = useNavigate()
  const [genres, setGenres] = useState(profile?.genres ?? [])
  const [moods, setMoods] = useState(profile?.moods ?? [])
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const tasteError = validateTaste(genres)
    if (tasteError) return setError(tasteError)
    await update.mutateAsync({ genres, moods })
    void requestRecsRefresh(true)
    navigate('/profile')
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-[1.9rem] leading-tight font-extrabold">Your taste</h1>
      <TastePicker
        genres={genres}
        moods={moods}
        onChange={(n) => {
          setGenres(n.genres)
          setMoods(n.moods)
        }}
      />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <Button onClick={save} disabled={update.isPending}>
        {update.isPending ? 'Saving…' : 'Save'}
      </Button>
    </section>
  )
}
