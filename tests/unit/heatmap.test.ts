import { describe, expect, it } from 'vitest'
import { buildHeatmap, heatLevel, localDateString } from '@/features/logs/heatmapData'

describe('heatmap', () => {
  it('builds 12 weeks of Mon..Sun ending in the current week', () => {
    const cols = buildHeatmap([], '2026-12-05') // a Saturday
    expect(cols).toHaveLength(12)
    expect(cols.every((c) => c.length === 7)).toBe(true)
    const last = cols[11]
    expect(last[0].date).toBe('2026-11-30') // Monday
    expect(last[5].date).toBe('2026-12-05')
    expect(last[6]).toMatchObject({ date: '2026-12-06', future: true })
  })
  it('sums pages (or minutes) per day', () => {
    const cols = buildHeatmap(
      [
        { log_date: '2026-12-04', pages: 20, minutes: null },
        { log_date: '2026-12-04', pages: 5, minutes: null },
        { log_date: '2026-12-03', pages: null, minutes: 45 },
      ],
      '2026-12-05',
    )
    const cells = cols.flat()
    expect(cells.find((c) => c.date === '2026-12-04')?.amount).toBe(25)
    expect(cells.find((c) => c.date === '2026-12-03')?.amount).toBe(45)
  })
  it('maps amounts to 5 levels', () => {
    expect([0, 5, 20, 45, 100].map(heatLevel)).toEqual([0, 1, 2, 3, 4])
  })
  it('uses the user time zone for "today"', () => {
    const d = new Date('2026-12-05T20:00:00Z')
    expect(localDateString(d, 'Asia/Kolkata')).toBe('2026-12-06')
    expect(localDateString(d, 'America/New_York')).toBe('2026-12-05')
  })
})
