import { Target } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUpdateProfile } from './api'

/** This year's reading goal on your profile: progress, or a prompt to set one. */
export function GoalCard({ booksThisYear }: { booksThisYear: number | undefined }) {
  const { session, profile } = useAuth()
  const update = useUpdateProfile(session?.user.id)
  const year = new Date().getFullYear()
  const goal = profile?.goal_year === year ? profile.yearly_goal : null
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(String(goal ?? 12))
  const done = booksThisYear ?? 0

  async function save() {
    const n = Math.round(Number(value))
    if (!(n >= 1 && n <= 1000)) return
    await update.mutateAsync({ yearly_goal: n, goal_year: year })
    setEditing(false)
  }

  if (editing)
    return (
      <form
        className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-surface p-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="flex flex-1 items-center gap-2 text-sm font-medium">
          Books to read in {year}
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-20"
            aria-label={`Books to read in ${year}`}
          />
        </label>
        <Button type="submit" size="sm" disabled={update.isPending}>
          Save
        </Button>
      </form>
    )

  if (!goal)
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex items-center gap-2 rounded-2xl border border-dashed border-stone-300 p-3 text-left text-sm text-stone-600"
      >
        <Target className="size-5 text-brand-600" aria-hidden />
        How many books will {year} hold? Set a reading goal
      </button>
    )

  const pct = Math.min(100, Math.round((done / goal) * 100))
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border border-stone-200 bg-surface p-4"
      data-testid="goal-card"
    >
      <div className="flex items-baseline justify-between">
        <h2 className="flex items-center gap-1.5 font-extrabold">
          <Target className="size-4 text-brand-600" aria-hidden /> {year} goal
        </h2>
        <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-brand-700">
          Change
        </button>
      </div>
      <div className="flex items-center gap-4">
        <div
          className="relative size-20 shrink-0"
          role="progressbar"
          aria-label={`${year} reading goal`}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(done, goal)}
        >
          <svg viewBox="0 0 36 36" className="size-full -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" className="stroke-stone-100" />
            {pct > 0 && (
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                strokeWidth="3.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${pct} 100`}
                className={done >= goal ? 'stroke-coral' : 'stroke-brand-600'}
              />
            )}
          </svg>
          <span className="font-book absolute inset-0 flex items-center justify-center text-lg font-extrabold">
            {pct}%
          </span>
        </div>
        <p className="text-sm text-stone-700">
          <span className="font-book text-xl font-semibold tabular-nums">{done}</span> of {goal} books
          {done >= goal
            ? '. The end! Goal reached.'
            : `, ${goal - done} ${goal - done === 1 ? 'chapter' : 'chapters'} of your year to go`}
        </p>
      </div>
    </div>
  )
}
