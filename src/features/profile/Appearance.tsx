import { Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUpdateProfile } from '@/features/profile/api'
import { setThemeChoice, themeChoice, type ThemeChoice } from '@/lib/theme'
import { cn } from '@/lib/utils'

const OPTIONS = [
  { value: 'device', label: 'Match device', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const

/** Keeps this device in step with the theme saved on the reader's profile. */
export function useSyncTheme() {
  const { profile } = useAuth()
  const saved = profile ? (profile.theme ?? 'device') : null
  useEffect(() => {
    if (saved && saved !== themeChoice()) setThemeChoice(saved)
  }, [saved])
}

/** Paper & Pine by day, Night Shelf by night, or whatever the device says. */
export function Appearance() {
  const { session } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const [choice, setChoice] = useState<ThemeChoice>(themeChoice)
  const pick = (next: ThemeChoice) => {
    setChoice(next)
    setThemeChoice(next)
    update.mutate({ theme: next === 'device' ? null : next })
  }
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold" id="appearance">
        Appearance
      </h2>
      <p className="-mt-1 text-sm text-stone-500">Paper & Pine by day, Night Shelf by night, or your pick.</p>
      <div role="radiogroup" aria-labelledby="appearance" className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            onClick={() => pick(value)}
            className={cn(
              'flex min-h-11 flex-col items-center gap-1 rounded-2xl border px-2 py-2.5 text-sm font-medium',
              choice === value
                ? 'border-brand-600 bg-brand-50 text-brand-700'
                : 'border-stone-200 bg-surface text-stone-700',
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
