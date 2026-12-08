import { describe, expect, it } from 'vitest'
import { cleanDescription } from '@/features/books/description'

describe('cleanDescription', () => {
  it('drops the prize banner, pull quotes, hashtags and the praise section', () => {
    const raw =
      "LONGLISTED FOR THE BAILEY'S WOMEN'S PRIZE FOR FICTION 'A quietly profound, humane tour de force' Guardian The beloved debut novel that will restore your faith in humanity #SmallAngryPlanet When Rosemary Harper joins the crew of the Wayfarer, she isn't expecting much. Spaceships are very small indeed. PRAISE FOR THE WAYFARERS 'Never less than deeply involving' DAILY MAIL 'So much fun to read' HEAT"
    expect(cleanDescription(raw)).toBe(
      "The beloved debut novel that will restore your faith in humanity When Rosemary Harper joins the crew of the Wayfarer, she isn't expecting much. Spaceships are very small indeed.",
    )
  })
  it('leaves an ordinary blurb alone', () => {
    const raw = 'A boy wizard goes to school. He makes friends, finds a stone and stops a dark lord from returning.'
    expect(cleanDescription(raw)).toBe(raw)
  })
  it('strips markdown bold', () => {
    expect(cleanDescription('**Now a major film.** A long journey across a cold and lonely sea, told in letters.')).toBe(
      'Now a major film. A long journey across a cold and lonely sea, told in letters.',
    )
  })
})
