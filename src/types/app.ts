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
  /** When the reader last opened Notifications; newer follows are unread. */
  follows_seen_at: string | null
  /** print, ebook, audio */
  reading_formats: string[]
  reading_frequency: 'daily' | 'weekly' | 'sometimes' | null
  /** Books the reader wants to finish in goal_year. */
  yearly_goal: number | null
  goal_year: number | null
  /** 'light' or 'dark'; null follows the device. */
  theme: 'light' | 'dark' | null
  /** Furthest onboarding chapter opened (1 to 6), 7 once finished. Never goes down. */
  onboarding_step: number
  /** The chapter where the reader chose to skip the rest of onboarding. */
  onboarding_skipped_from: number | null
  onboarded_at: string | null
  first_log_at: string | null
  first_post_at: string | null
} & SocialFields

/** Bio and social accounts, shown on a reader's profile. Handles are stored without the @. */
export type SocialFields = {
  bio: string | null
  x_handle: string | null
  instagram_handle: string | null
  linkedin_handle: string | null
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
  /** The original-language title when we show the English one. */
  original_title?: string | null
  isbn13: string | null
  details_fetched_at?: string | null
  /** Open Library readers; used to rank and collapse look-alike records. */
  popularity?: number
}

/** paused: put down for now; dnf: did not finish. */
export type ShelfStatus = 'want' | 'reading' | 'read' | 'paused' | 'dnf'
export type BookSource =
  'self' | 'onboarding' | 'friend' | 'video' | 'for_you' | 'photo' | 'series' | 'import'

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
  read_precision: ReadPrecision | null
  review: string | null
  /** The review shows on the book's page (to whoever can see this shelf entry). */
  review_shared?: boolean
  updated_at: string
  /** Who can see it on your shelves. */
  visibility: Visibility
  /** The digital bookmark: the page you've read up to. Null until you log a page. */
  current_page?: number | null
  /** Your edition's page count, when it differs from the catalogue's. */
  page_count_override?: number | null
}

export type Visibility = 'public' | 'followers' | 'private'

export type ReadPrecision = 'day' | 'month' | 'year' | 'range' | 'unknown'

export type ShelfItem = UserBook & { book: Book }

export type ReadingLog = {
  id: string
  user_id: string
  book_id: string
  log_date: string
  /** Pages read that day: worked out from where the bookmark was before (start_page). */
  pages: number | null
  minutes: number | null
  note: string | null
  created_at: string
  /** Where the bookmark was before this sitting, and the page it reached. */
  start_page?: number | null
  end_page?: number | null
  book?: (Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'> & Partial<Pick<Book, 'page_count'>>) | null
}

export type Quote = {
  id: string
  user_id: string
  book_id: string
  image_path: string | null
  text: string | null
  page: number | null
  created_at: string
}

export type PostKind = 'log' | 'quote' | 'finished' | 'recommended' | 'goal' | 'milestone'

export type PublicProfile = {
  id: string
  username: string
  display_name: string | null
  avatar_url: string | null
  streak_days: number
  best_streak: number
} & Partial<SocialFields>

export type FeedPost = {
  id: string
  kind: PostKind
  created_at: string
  caption: string | null
  author: Pick<PublicProfile, 'id' | 'username' | 'display_name' | 'avatar_url'>
  book: (Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'> & { page_count?: number | null }) | null
  log: {
    id?: string
    pages: number | null
    minutes: number | null
    note: string | null
    log_date: string
    /** The page the bookmark reached. */
    end_page?: number | null
  } | null
  quote: { text: string | null; image_path: string | null; page: number | null } | null
  kudos_count: number
  comment_count: number
  i_kudoed: boolean
  /** The author's stars, on finished and review posts. */
  rating?: number | null
}

export type Comment = {
  id: string
  post_id: string
  user_id: string
  body: string
  created_at: string
  author?: Pick<PublicProfile, 'username' | 'display_name'>
}

export type RecStatus = 'added' | 'reading' | 'read' | 'paused' | 'dnf' | 'dismissed'

export type FriendRec = {
  id: string
  from_user: string
  to_user: string
  book_id: string
  note: string | null
  status: RecStatus
  seen_at: string | null
  created_at: string
  book?: Pick<Book, 'id' | 'title' | 'authors' | 'cover_url'>
  from?: Pick<PublicProfile, 'id' | 'username' | 'display_name'>
  to?: Pick<PublicProfile, 'id' | 'username' | 'display_name'>
}
