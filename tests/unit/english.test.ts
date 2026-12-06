import { describe, expect, it } from 'vitest'
import { englishTitle, mayBeForeign } from '../../supabase/functions/_shared/english.ts'

describe('englishTitle', () => {
  it('uses the English edition title for a foreign work title', () => {
    expect(englishTitle('O Alquimista', { title: 'The Alchemist', language: ['eng'] })).toEqual({
      title: 'The Alchemist',
      original_title: 'O Alquimista',
      foreign_only: false,
    })
    expect(
      englishTitle('Cien años de soledad', { title: 'One Hundred Years of Solitude', language: ['eng'] })
        .title,
    ).toBe('One Hundred Years of Solitude')
  })
  it('leaves English titles alone, even when an edition uses another English title', () => {
    expect(
      englishTitle("Harry Potter and the Philosopher's Stone", {
        title: "Harry Potter and the Sorcerer's Stone",
        language: ['eng'],
      }).title,
    ).toBe("Harry Potter and the Philosopher's Stone")
    expect(
      englishTitle('Atomic Habits', { title: 'Atomic Habits', language: ['eng'] }).original_title,
    ).toBeNull()
  })
  it('hides works with no English edition', () => {
    expect(englishTitle('El alquimista', { title: 'El alquimista', language: ['spa'] }).foreign_only).toBe(
      true,
    )
  })
  it('keeps works whose editions have no language', () => {
    expect(englishTitle('El alquimista', { title: 'El alquimista' }).foreign_only).toBe(false)
  })
})

describe('mayBeForeign', () => {
  it.each([
    ['O Alquimista', true],
    ['La sombra del viento', true],
    ['Der Prozess', true],
    ['Les Misérables', true],
    ['The Hobbit', false],
    ['A Game of Thrones', false],
    ['Die Hard', false],
    ['Pride and Prejudice', false],
  ])('%s -> %s', (t, want) => expect(mayBeForeign(t)).toBe(want))
})

describe('mayBeForeign with English short words', () => {
  it.each([
    ["The E-myth: why most businesses don't work and what to do about it", false],
    ['What to Do When You Are Dead', false],
    ['Os Lusíadas', true],
  ])('%s -> %s', (t, want) => expect(mayBeForeign(t)).toBe(want))
})
