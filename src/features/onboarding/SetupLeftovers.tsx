import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { copy } from '@/copy'
import { useAuth } from '@/features/auth/AuthProvider'

/** Onboarding chapters a reader can skip, and where to pick each one up later. */
const LEFTOVERS = [
  { chapter: 4, to: '/import/library', label: () => copy.welcome.bookshelf },
  { chapter: 5, to: '/profile/edit', label: () => copy.welcome.socials },
  { chapter: 6, to: '/people', label: () => copy.welcome.crew },
]

const dismissKey = (userId: string) => `setup-leftovers-done:${userId}`

/** Shown on the feed to readers who skipped the end of onboarding, until they dismiss it. */
export function SetupLeftovers() {
  const { profile } = useAuth()
  const from = profile?.onboarding_skipped_from ?? null
  const [dismissed, setDismissed] = useState(
    () => !profile || localStorage.getItem(dismissKey(profile.id)) === '1',
  )
  if (!profile || from === null || dismissed) return null
  const items = LEFTOVERS.filter((l) => l.chapter >= from)
  return (
    <section
      aria-label={copy.welcome.leftoversTitle}
      data-testid="setup-leftovers"
      className="rounded-[var(--radius-card)] border border-stone-200 bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-extrabold">{copy.welcome.leftoversTitle}</h2>
          <p className="text-sm text-stone-600">{copy.welcome.leftoversSub}</p>
        </div>
        <button
          type="button"
          className="shrink-0 text-sm font-semibold text-brand-600"
          onClick={() => {
            localStorage.setItem(dismissKey(profile.id), '1')
            setDismissed(true)
          }}
        >
          {copy.welcome.leftoversDone}
        </button>
      </div>
      <ul className="mt-2 divide-y divide-stone-200">
        {items.map((l) => (
          <li key={l.chapter}>
            <Link to={l.to} className="flex items-center justify-between py-2.5 font-medium">
              {l.label()}
              <ChevronRight className="size-4 text-stone-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
