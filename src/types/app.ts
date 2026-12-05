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
