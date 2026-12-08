import { Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUpdateProfile } from '@/features/profile/api'
import { setThemeChoice, themeChoice, type ThemeChoice } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { copy } from '@/copy'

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
      <h2 className="font-extrabold" id="appearance">
        Appearance
      </h2>
      <p className="-mt-1 text-sm text-stone-500">{copy.hints.appearance}</p>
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

/** One tap between Paper & Pine and Night Shelf, at the top of your profile. */
export function ThemeToggle() {
  const { session } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const flip = () => {
    const next = dark ? 'light' : 'dark'
    setDark(!dark)
    setThemeChoice(next)
    update.mutate({ theme: next })
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      onClick={flip}
      className="relative flex h-9 w-16 shrink-0 items-center rounded-full bg-stone-100 p-1 ring-1 ring-stone-200"
    >
      <span
        className={cn(
          'flex size-7 items-center justify-center rounded-full bg-surface text-brand-700 shadow-sm transition-transform',
          dark && 'translate-x-7',
        )}
      >
        {dark ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
      </span>
    </button>
  )
}
