import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'

export function Profile() {
  const { profile, session, signOut } = useAuth()
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">{profile?.display_name ?? 'Profile'}</h1>
        <p className="text-stone-500">@{profile?.username}</p>
        <p className="text-sm text-stone-500">{session?.user.email}</p>
      </div>
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Your taste</h2>
        <p className="mt-1 text-sm text-stone-600">{profile?.genres.join(', ') || 'No genres yet'}</p>
        <p className="text-sm text-stone-600">{profile?.moods.join(', ')}</p>
        <Link to="/profile/taste" className="mt-3 inline-block text-sm font-medium text-brand-600">
          Edit taste
        </Link>
      </div>
      <Button variant="outline" onClick={signOut}>
        Sign out
      </Button>
    </section>
  )
}
