import { BookOpen } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export function SignIn() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function sendLink(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setStatus('sending')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) {
      setError(error.message)
      setStatus('error')
    } else setStatus('sent')
  }

  // Only offer Google when it is switched on in Supabase (Auth > Providers).
  const { data: googleOn } = useQuery({
    queryKey: ['auth-settings'],
    enabled: isSupabaseConfigured,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      })
      if (!res.ok) return false
      const body = (await res.json()) as { external?: { google?: boolean } }
      return Boolean(body.external?.google)
    },
  })

  async function google() {
    await supabase?.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-6 px-6 py-10">
      <div className="text-center">
        <BookOpen className="mx-auto size-12 text-brand-600" aria-hidden />
        <h1 className="mt-3 text-3xl font-bold">Social Book</h1>
        <p className="mt-1 text-stone-600">Track your reading with friends.</p>
      </div>

      {!isSupabaseConfigured ? (
        <p className="rounded-xl bg-amber-100 p-4 text-sm text-amber-900">
          Supabase is not connected yet. Copy .env.example to .env.local and add your project URL and anon
          key, then restart <code>npm run dev</code>.
        </p>
      ) : status === 'sent' ? (
        <p className="rounded-xl bg-green-50 p-4 text-center text-green-900">
          Check <strong>{email}</strong> for a sign-in link.
        </p>
      ) : (
        <>
          <form onSubmit={sendLink} className="flex flex-col gap-3">
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Button type="submit" disabled={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
            </Button>
            {error && <p className="text-sm text-red-700">{error}</p>}
          </form>
          {googleOn && (
            <>
              <div className="flex items-center gap-3 text-xs text-stone-500">
                <span className="h-px flex-1 bg-stone-200" /> or <span className="h-px flex-1 bg-stone-200" />
              </div>
              <Button variant="outline" onClick={google}>
                Continue with Google
              </Button>
            </>
          )}
        </>
      )}
    </div>
  )
}
