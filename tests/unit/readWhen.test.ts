import { describe, expect, it } from 'vitest'
import { readWhenColumns, readWhenLabel, readWhenOf, validateReadWhen } from '@/features/books/readWhen'

const today = new Date('2026-12-05T10:00:00')

describe('readWhen', () => {
  it('stores a month as its first and last day', () => {
    expect(readWhenColumns({ kind: 'month', month: '2024-02' })).toEqual({
      read_precision: 'month',
      started_at: '2024-02-01T12:00:00Z',
      finished_at: '2024-02-29T12:00:00Z',
    })
  })
  it('round-trips each kind', () => {
    for (const w of [
      { kind: 'month', month: '2025-07' },
      { kind: 'range', from: '2025-01-03', to: '2025-02-10' },
      { kind: 'day', day: '2025-03-09' },
      { kind: 'unknown' },
    ] as const)
      expect(readWhenOf(readWhenColumns(w))).toEqual(w)
  })
  it('labels', () => {
    expect(readWhenLabel(readWhenColumns({ kind: 'month', month: '2024-03' }))).toBe('Read Mar 2024')
    expect(readWhenLabel(readWhenColumns({ kind: 'range', from: '2024-03-03', to: '2024-04-20' }))).toBe(
      'Read 3 Mar 2024 – 20 Apr 2024',
    )
    expect(readWhenLabel(readWhenColumns({ kind: 'unknown' }))).toBeNull()
  })
  it('rejects future and backwards dates', () => {
    expect(validateReadWhen({ kind: 'month', month: '2027-01' }, today)).toMatch(/future/)
    expect(validateReadWhen({ kind: 'range', from: '2025-05-02', to: '2025-05-01' }, today)).toMatch(/after/)
    expect(validateReadWhen({ kind: 'range', from: '2025-05-01', to: '' }, today)).toMatch(/Pick/)
    expect(validateReadWhen({ kind: 'month', month: '2026-12' }, today)).toBeNull()
  })
})
