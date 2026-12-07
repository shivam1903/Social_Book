import { describe, expect, it } from 'vitest'
import { buildHeatmap, datedReadDays, heatLevel, localDateString } from '@/features/logs/heatmapData'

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
  it('counts past reads with exact dates as reading days, not month-only or undated ones', () => {
    const read = (read_precision: string, started_at: string | null, finished_at: string | null) => ({
      status: 'read',
      read_precision,
      started_at,
      finished_at,
    })
    const days = datedReadDays(
      [
        read('range', '2026-11-10T12:00:00Z', '2026-11-12T12:00:00Z'),
        read('day', null, '2026-11-20T12:00:00Z'),
        read('month', '2026-10-01T12:00:00Z', '2026-10-31T12:00:00Z'),
        read('unknown', null, null),
      ],
      'Asia/Kolkata',
    )
    expect([...days.keys()].sort()).toEqual(['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-20'])
    expect(days.get('2026-11-11')?.[0].last).toBe(false)
    expect(days.get('2026-11-12')?.[0].last).toBe(true)
    const cells = buildHeatmap([], '2026-12-05', 12, days).flat()
    expect(cells.find((c) => c.date === '2026-11-11')).toMatchObject({ amount: 0, read: true })
    expect(cells.find((c) => c.date === '2026-11-13')?.read).toBe(false)
  })
})
