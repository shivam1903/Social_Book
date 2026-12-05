// Hand-written row types until `npm run db:types` generates src/types/db.ts.
export type Profile = {
  id: string
  username: string | null
  display_name: string | null
  avatar_url: string | null
  genres: string[]
  moods: string[]
  onboarded: boolean
  time_zone: string
  streak_days: number
  best_streak: number
  last_log_date: string | null
}

export type Book = {
  id: string
  ol_work_key: string
  title: string
  authors: string[]
  description: string | null
  subjects: string[]
  cover_url: string | null
  page_count: number | null
  first_published: number | null
  isbn13: string | null
  details_fetched_at?: string | null
}

export type ShelfStatus = 'want' | 'reading' | 'read'
export type BookSource = 'self' | 'onboarding' | 'friend' | 'video' | 'for_you'

export type UserBook = {
  user_id: string
  book_id: string
  status: ShelfStatus
  rating: number | null
  source: BookSource
  favourite: boolean
  added_at: string
  started_at: string | null
  finished_at: string | null
}

export type ShelfItem = UserBook & { book: Book }
