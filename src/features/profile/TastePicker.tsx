import { Chip } from '@/components/ui/chip'
import { GENRES, MOODS, toggle } from './taste'

export function TastePicker({
  genres,
  moods,
  onChange,
}: {
  genres: string[]
  moods: string[]
  onChange: (next: { genres: string[]; moods: string[] }) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 font-semibold">Genres you enjoy</legend>
        <div className="flex flex-wrap gap-2">
          {GENRES.map((g) => (
            <Chip
              key={g}
              label={g}
              selected={genres.includes(g)}
              onToggle={() => onChange({ genres: toggle(genres, g), moods })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Moods you're in for</legend>
        <div className="flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <Chip
              key={m}
              label={m}
              selected={moods.includes(m)}
              onToggle={() => onChange({ genres, moods: toggle(moods, m) })}
            />
          ))}
        </div>
      </fieldset>
    </div>
  )
}
