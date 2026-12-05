export const GENRES = [
  'Fantasy',
  'Science fiction',
  'Mystery',
  'Thriller',
  'Romance',
  'Historical fiction',
  'Literary fiction',
  'Horror',
  'Young adult',
  'Classics',
  'Biography',
  'Memoir',
  'History',
  'Science',
  'Self-help',
  'Business',
  'Philosophy',
  'Poetry',
  'Graphic novels',
  'Humor',
] as const

export const MOODS = [
  'Cozy',
  'Dark',
  'Funny',
  'Fast-paced',
  'Literary',
  'Hopeful',
  'Emotional',
  'Mind-bending',
  'Adventurous',
  'Reflective',
] as const

export const MIN_GENRES = 3

export function validateTaste(genres: string[]): string | null {
  return genres.length < MIN_GENRES ? `Pick at least ${MIN_GENRES} genres.` : null
}

export function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

/** Lowercases and checks the username rule enforced in the database. */
export function normaliseUsername(raw: string): { value: string; error: string | null } {
  const value = raw.trim().toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(value)) {
    return { value, error: 'Use 3 to 20 letters, numbers or underscores.' }
  }
  return { value, error: null }
}
