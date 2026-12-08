import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { isoDay, validateReadWhen, type ReadWhen } from './readWhen'

const select =
  'h-11 rounded-xl border border-stone-300 bg-surface px-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

/** "When did you read it?": don't remember, a year, or dates. Older month entries show as their year. */
export function ReadWhenPicker({
  value,
  onChange,
  legend = 'When did you read it?',
}: {
  value: ReadWhen
  onChange: (w: ReadWhen) => void
  legend?: string
}) {
  const today = new Date()
  const thisYear = today.getFullYear()
  const error = validateReadWhen(normaliseReadWhen(value), today)
  const kinds = [
    ['unknown', "Don't remember"],
    ['year', 'A year'],
    ['range', 'Dates'],
  ] as const
  const kind = value.kind === 'day' ? 'range' : value.kind === 'month' ? 'year' : value.kind

  function pick(k: (typeof kinds)[number][0]) {
    if (k === 'unknown') onChange({ kind: 'unknown' })
    if (k === 'year') onChange({ kind: 'year', year: String(thisYear) })
    if (k === 'range') onChange({ kind: 'range', from: '', to: isoDay(today) })
  }

  const year =
    value.kind === 'year' ? value.year : value.kind === 'month' ? value.month.slice(0, 4) : String(thisYear)
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">{legend}</legend>
      <div role="radiogroup" className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm">
        {kinds.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => pick(k)}
            className={cn('rounded-full py-1.5', kind === k && 'bg-surface font-semibold shadow-sm')}
          >
            {label}
          </button>
        ))}
      </div>
      {(value.kind === 'year' || value.kind === 'month') && (
        <select
          aria-label="Year"
          className={select}
          value={year}
          onChange={(e) => onChange({ kind: 'year', year: e.target.value })}
        >
          {Array.from({ length: 70 }, (_, i) => thisYear - i).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      )}
      {(value.kind === 'range' || value.kind === 'day') && (
        <div className="flex items-center gap-2 text-sm">
          <label className="flex flex-1 flex-col gap-1">
            Started
            <Input
              type="date"
              max={isoDay(today)}
              value={value.kind === 'range' ? value.from : ''}
              onChange={(e) =>
                onChange({
                  kind: 'range',
                  from: e.target.value,
                  to: value.kind === 'range' ? value.to : value.day,
                })
              }
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            Finished
            <Input
              type="date"
              max={isoDay(today)}
              value={value.kind === 'range' ? value.to : value.day}
              onChange={(e) =>
                onChange({
                  kind: 'range',
                  from: value.kind === 'range' ? value.from : '',
                  to: e.target.value,
                })
              }
            />
          </label>
        </div>
      )}
      {value.kind === 'range' && !value.from && value.to && (
        <p className="text-xs text-stone-500">Only know when you finished? Leave the start empty.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** A range with only an end date is a single finishing day. */
export function normaliseReadWhen(w: ReadWhen): ReadWhen {
  return w.kind === 'range' && !w.from && w.to ? { kind: 'day', day: w.to } : w
}
