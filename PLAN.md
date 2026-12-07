# Strava for Readers: prototype build plan (free tools only)

Dec 5, 2026 · @Shivam Agrawal

## TL;DR

Build a web-first PWA with Next.js + Supabase, use free book APIs (Open Library, Google Books) for data, Supabase's built-in embedding model for taste matching, and the free Gemini API tier for pulling book titles out of video links and screenshots. A setup step and eight milestones take you from an empty folder to a deployed app with logging, a friend feed, friend recommendations, video-link import and a personalised recommendation list. Total cost: $0 if you stay inside the free tiers listed at the end.

How to use this plan with Claude Code:

1. Create an empty folder, open a terminal in it and run `claude`.
2. Paste this whole doc (or save it as `PLAN.md` in the folder) so Claude Code has the full context. Ask it to write a `CLAUDE.md` from it first.
3. Work one milestone at a time. Paste that milestone's starter prompt, let it build, then run the acceptance checks yourself before moving on.
4. Commit to git after each milestone passes, so you can always roll back.

## Prototype scope

The prototype proves one loop: a reader logs books, friends see and recommend books, and the app returns a ranked reading list that gets better as they use it. It builds on the MVP order in the [earlier research report](https://claude.ai/artifact/9X9C1BByCWquGJM5EBMvQQ). Anything that does not serve that loop waits.

**In the prototype**

- Email and Google sign-in, a profile with display name and avatar.
- Onboarding: pick genres and moods, pick 3 to 5 favourite books. Editable later in Settings at any time.
- Book search backed by Open Library, with Google Books as a fallback for covers and descriptions. Books are cached in your own database on first use.
- Shelves: Want to read, Reading, Read, plus a 1 to 5 star rating.
- Daily reading log: book, pages or minutes, optional note. Streak counter.
- Quote photos: upload a photo of a page, crop it, optional OCR to text, share to the feed.
- Friends: follow by username, a feed of friends' logs and quotes, kudos and comments.
- Friend recommendations: recommend a book with a note; it lands in the friend's Want to read list, tagged with who sent it.
- Video import: paste a YouTube Short URL, or upload an Instagram screenshot or paste a caption. The app extracts book titles, matches them to the catalogue, shows a fit score and adds them with one tap.
- "For you" list: books ranked by similarity to your taste, boosted by friend recs and saved video picks, each with a one-line reason.
- Installable PWA on Android and iOS home screens.

**Explicitly out (later)**

- Native iOS or Android apps and push notifications.
- Reading groups, challenges, leaderboards, badges.
- Goodreads CSV import (good next step after the prototype).
- Collaborative filtering and Gorse; needs real user volume first.
- Downloading or scraping Instagram videos; it breaks Instagram's terms.
- Direct messages, moderation tools, blocking and reporting beyond a basic hide.
- Payments, ads, affiliate links.
- Importing the full Open Library dump; the prototype caches books on demand instead.

## Tech stack

The app is a static React PWA on Netlify, with all server work in Supabase. That split matters for staying free: Netlify's free plan now runs on 300 credits a month and meters server compute, while serving static files is cheap. Supabase's free plan covers the database, sign-in, photo storage, vector search and 500,000 server-function calls a month.

| Layer | Choice | Why this one |
| --- | --- | --- |
| Front end | [Vite](https://vite.dev) + React + TypeScript | Fast local dev, builds to plain static files, so no server cost on Netlify. Claude Code is very fluent in it. |
| Styling and UI | Tailwind CSS + [shadcn/ui](https://ui.shadcn.com) | Free, copy-in components, easy to make mobile-first. |
| Routing and data | React Router + TanStack Query | Simple pages; caching and optimistic updates for kudos and logs. |
| Mobile | [vite-plugin-pwa](https://vite-pwa-org.netlify.app) | Installable on Android and iOS home screens, offline shell, camera access through the browser. No app store needed. |
| Database | [Supabase](https://supabase.com/pricing) Postgres + `pgvector` | Relational data for the social graph plus vector search for recommendations, in one free database. |
| Sign-in | Supabase Auth (email magic link, Google) | Free up to 50,000 monthly active users. Row Level Security keeps each user's data private. |
| Photo storage | Supabase Storage | Quote photos and avatars; 1 GB free. Compress images in the browser before upload. |
| Server functions | Supabase Edge Functions (Deno) | Keeps API keys secret; book search proxy, video import, recommendation refresh. |
| Embeddings | Supabase built-in [`gte-small`](https://supabase.com/docs/guides/functions/ai-models) (384 dimensions) | Runs inside Edge Functions with no API key and no per-call price. English only, 512-token input cap, which fits book blurbs. |
| LLM | Google Gemini API free tier, Flash-Lite model | Extracts book titles from captions, screenshots and YouTube links; writes "why you'll like it" lines. Can read a public YouTube URL directly. Fallback: Groq free tier with an open model. |
| OCR for quote photos | [Tesseract.js](https://tesseract.projectnaptha.com) in the browser | Free, runs on the phone, no server calls. |
| Book data | [Open Library API](https://openlibrary.org/developers/api) + Google Books API | Open Library is free and CC0; Google Books fills missing covers and descriptions. |
| Video metadata | YouTube Data API v3 `videos.list` | Title and description of a Short; creators often list books there. |
| Hosting | Netlify (static site) | Free, git-based deploys, simple custom domain. Cloudflare Pages is the backup. |
| Tests | Vitest + Playwright | Free; Playwright runs the acceptance checks in a real browser. |

Why not Next.js: it works on Netlify, but its server rendering uses metered compute credits. A static Vite app plus Supabase functions keeps Netlify usage to file serving only. Why not Firebase: its free plan is fine, but it has no vector search or SQL, and both matter for recommendations and the friend graph.

## Data model

Twelve Postgres tables in Supabase cover the prototype. Books are a shared catalogue cached from Open Library; everything else belongs to a user and is protected by Row Level Security (RLS). Vectors are 384 numbers long to match `gte-small`.

| Table | Key columns | Purpose |
| --- | --- | --- |
| `profiles` | `id` (= auth user id), `username` unique, `display_name`, `avatar_url`, `genres text[]`, `moods text[]`, `taste_vector vector(384)`, `streak_days`, `last_log_date` | One row per user; genre and mood picks are editable at any time. |
| `books` | `id`, `ol_work_key` unique, `google_volume_id`, `isbn13`, `title`, `authors text[]`, `description`, `subjects text[]`, `cover_url`, `page_count`, `first_published`, `embedding vector(384)` | Shared catalogue, filled on first search or import. |
| `user_books` | `user_id`, `book_id` (together the key), `status` (want, reading, read), `rating` 1 to 5, `source` (self, onboarding, friend, video, for\_you), `added_at`, `finished_at` | A user's shelves and ratings. `source` shows where each book came from. |
| `reading_logs` | `id`, `user_id`, `book_id`, `log_date`, `pages`, `minutes`, `note` | Daily logs; drive streaks and stats. |
| `quotes` | `id`, `user_id`, `book_id`, `image_path`, `text`, `page` | Quote photos and their OCR text. |
| `posts` | `id`, `user_id`, `kind` (log, quote, finished, recommended), `book_id`, `log_id`, `quote_id`, `caption`, `created_at` | One row per feed item, so the feed is a single query. |
| `kudos` | `post_id`, `user_id` (together the key) | Likes on posts. |
| `comments` | `id`, `post_id`, `user_id`, `body`, `created_at` | Comments on posts. |
| `follows` | `follower_id`, `followee_id` (together the key) | The friend graph; a mutual follow counts as friends. |
| `friend_recs` | `id`, `from_user`, `to_user`, `book_id`, `note`, `status` (added, reading, read, dismissed) | Friend recommendations; a trigger inserts the book into the receiver's `user_books` as want, source friend. |
| `imports`, `import_items` | `imports`: `id`, `user_id`, `kind` (youtube, screenshot, caption), `url`, `raw_text`, `status`. `import_items`: `import_id`, `title_guess`, `author_guess`, `book_id`, `fit_score`, `added` | Video and screenshot imports and the books found in each. |
| `recommendations` | `user_id`, `book_id`, `score`, `reason`, `generated_at` | The cached "For you" list, refreshed after shelf changes. |

Rules to give Claude Code with the schema:

- Enable `pgvector` and add an HNSW index on `books.embedding`.
- RLS on every table. A user writes only their own rows; posts, kudos and comments are readable by the author and their followers; `friend_recs` are readable by sender and receiver.
- A SQL function `match_books(user_id, limit)` returns the nearest books to the user's `taste_vector`, skipping books already on their shelves.
- Keep schema changes as numbered migration files in `supabase/migrations/`, never edited by hand in the dashboard.

## Folder structure

One repository holds the web app and the Supabase project, so Claude Code sees both at once.

```
shelfstride/                 # rename to your app name
├─ CLAUDE.md                 # project rules for Claude Code (from this plan)
├─ PLAN.md                   # this document
├─ .env.local                # local secrets, never committed
├─ .env.example              # variable names only, committed
├─ netlify.toml              # build command, SPA redirect, headers
├─ index.html
├─ vite.config.ts            # includes vite-plugin-pwa
├─ public/                   # icons, manifest images
├─ src/
│  ├─ main.tsx, App.tsx      # router and providers
│  ├─ lib/                   # supabase client, query client, utils
│  ├─ types/                 # generated DB types (supabase gen types)
│  ├─ features/
│  │  ├─ auth/               # sign-in, onboarding
│  │  ├─ books/              # search, book page, shelves
│  │  ├─ logs/               # daily log, streaks
│  │  ├─ quotes/             # photo capture, crop, OCR
│  │  ├─ feed/               # feed, kudos, comments
│  │  ├─ friends/            # follow, friend recs
│  │  ├─ imports/            # YouTube / screenshot / caption import
│  │  └─ recs/               # For you list
│  ├─ components/ui/         # shadcn components
│  └─ pages/                 # route-level screens
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/            # numbered SQL files
│  ├─ seed.sql               # demo users and books
│  └─ functions/
│     ├─ _shared/            # gemini, openlibrary, embed helpers
│     ├─ book-search/
│     ├─ embed-book/
│     ├─ import-media/
│     └─ refresh-recs/
└─ tests/
   ├─ unit/                  # Vitest
   └─ e2e/                   # Playwright acceptance checks
```

## Accounts, keys and env vars

You need five free accounts and two env vars in the browser app; every other key lives only in Supabase function secrets. None of these need a credit card.

**Install on your machine first:** Node.js 20 or newer, git, the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), and Docker Desktop (free for personal use; it runs a local Supabase so you can develop without touching the cloud project).

| Variable | Where it lives | How to get it free |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env.local` and Netlify env | Supabase dashboard > Project Settings > API > Project URL. |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` and Netlify env | Same page, the anon or publishable key. Safe in the browser because RLS protects the data. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase function secrets only (set automatically in hosted functions) | Same page. Never put it in the front end or in Netlify. |
| `GEMINI_API_KEY` | `supabase secrets set` | [Google AI Studio](https://aistudio.google.com) > Get API key. Free tier, no card. |
| `GOOGLE_API_KEY` | `supabase secrets set` | [Google Cloud Console](https://console.cloud.google.com): create a project, enable "Books API" and "YouTube Data API v3", create one API key and restrict it to those two APIs. |
| `OPENLIBRARY_USER_AGENT` | `supabase secrets set` | No sign-up. Set it to `AppName/0.1 (your contact)`; Open Library allows higher rates for identified clients. |
| `GROQ_API_KEY` (optional) | `supabase secrets set` | [console.groq.com](https://console.groq.com) > API Keys. Only if Gemini limits bite. |

Google sign-in is configured in the dashboards, not in env vars: create an OAuth client in Google Cloud Console (APIs & Services > Credentials), then paste its client ID and secret into Supabase > Authentication > Providers > Google. Add your Netlify URL and `http://localhost:5173` to Supabase's allowed redirect URLs.

## Milestones

Build in this order: a setup step, then eight milestones, each ending in something you can click through. Each one lists what gets built, the checks that prove it works, and a starter prompt to paste into Claude Code. Run the checks yourself, commit, then move on. Rough pace for a part-time builder: one milestone every 2 to 4 evenings.

### M0. Project setup and first deploy

An empty app that signs nothing in yet, but runs locally against a local Supabase and is live on Netlify. Deploying on day one flushes out hosting problems early.

- [ ] `npm run dev` shows a home page at `http://localhost:5173`.
- [ ] `supabase start` runs and the app reads a row from a test table.
- [ ] The site is live on a `*.netlify.app` URL and a page refresh on any route does not 404.
- [ ] `CLAUDE.md` exists and `npm run lint` and `npm test` pass.

```text
Read PLAN.md in this folder. It is the build plan for a "Strava for readers" PWA.
Do milestone M0 only.
1. Write CLAUDE.md summarising the stack, folder structure, coding rules (TypeScript strict, feature folders, all DB changes as numbered migrations in supabase/migrations, no secrets in the front end) and the milestone list.
2. Scaffold a Vite + React + TypeScript app with Tailwind, shadcn/ui, React Router, TanStack Query, ESLint, Prettier, Vitest and Playwright, using the folder structure in PLAN.md.
3. Run `supabase init`, add a src/lib/supabase.ts client that reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, and create .env.example.
4. Add netlify.toml with build command `npm run build`, publish dir `dist`, and a /* -> /index.html 200 redirect for client routing.
5. Add a mobile-first app shell with a bottom tab bar: Feed, For you, Log, Shelves, Profile (placeholder pages).
Ask me before installing anything outside npm. At the end, list the exact commands I should run to start Supabase locally and deploy to Netlify.
```

### M1. Sign-in, profile and taste settings

Users sign in with email magic link or Google, choose a unique username, and pick genres and moods. They can change these at any time from Profile > Taste.

- [ ] A new user can sign up, is sent to onboarding, and lands on Feed afterwards.
- [ ] Usernames are unique and the form says so when one is taken.
- [ ] Changing genres in Settings is saved and survives a reload.
- [ ] Signed-out users are redirected to sign-in on every app route.
- [ ] A second test user cannot read or edit the first user's profile row directly (RLS check in a SQL test).

```text
Do milestone M1 from PLAN.md.
- Migration: profiles table as in the Data model section (taste_vector can be added now as vector(384); enable pgvector), with RLS, plus a trigger that creates a profile row on auth sign-up.
- Auth with Supabase: email magic link and Google OAuth. Add an AuthProvider and a protected-route wrapper.
- Onboarding flow, step 1: username + display name; step 2: pick genres (chips, at least 3) and moods (chips, e.g. cozy, dark, funny, fast-paced, literary, hopeful). Step 3 (favourite books) is a placeholder until M2.
- Profile > Taste screen to edit genres and moods any time.
- Generate DB types with `supabase gen types typescript --local > src/types/db.ts`.
- Add a Playwright test for sign-up -> onboarding -> feed using the local Supabase Inbucket mail for the magic link.
```

### M2. Book catalogue, search and shelves

Users search for books, open a book page, put books on Want to read, Reading or Read, and rate them. Onboarding step 3 asks for 3 to 5 favourites. Every new book gets an embedding.

- [ ] Searching "project hail mary" returns the right book with a cover within 2 seconds.
- [ ] Adding a book stores it once in `books`; a second user adding it does not create a duplicate.
- [ ] Every row in `books` has a non-null `embedding` within a minute of being added.
- [ ] Shelves page shows three tabs with correct counts; rating a book updates instantly.
- [ ] The seed script loads at least 1,500 popular books across 20 genres, all embedded.

```text
Do milestone M2 from PLAN.md.
- Migrations: books and user_books tables as in the Data model section, RLS (books readable by all signed-in users, inserted only by functions), HNSW index on books.embedding.
- Edge Function book-search: query Open Library search.json (send OPENLIBRARY_USER_AGENT, limit to 1 request/second with a small queue), fall back to Google Books (GOOGLE_API_KEY) for missing covers or descriptions. Upsert results into books keyed on ol_work_key and return them.
- Edge Function embed-book: build text "title. authors. subjects. description" (trim to about 400 words), embed with `new Supabase.ai.Session('gte-small')` using mean_pool and normalize, save to books.embedding. Call it from a database webhook on books insert, and add a backfill mode for rows with null embedding.
- UI: search page with debounce, book detail page, shelf buttons, 1-5 star rating, Shelves page with three tabs.
- Onboarding step 3: pick 3-5 favourite books via search; save as user_books status=read, rating=5, source=onboarding.
- scripts/seed-catalog.ts: for 20 genres, pull the top ~100 works per Open Library subject, upsert, then run the embedding backfill. Respect the rate limit.
```

### M3. Daily reading log, streaks and quote photos

The Strava part: log today's reading in under 10 seconds, see a streak, and snap a photo of a favourite line.

- [ ] Logging pages or minutes for a book on the Reading shelf takes 3 taps from the Log tab.
- [ ] Streak increases on consecutive days and resets after a missed day (unit-tested with fixed dates and the user's time zone).
- [ ] On a phone, Add quote opens the camera; the photo is compressed to under 500 KB before upload.
- [ ] OCR text appears and is editable before posting; posting works with OCR skipped.
- [ ] Each log and quote creates a `posts` row.

```text
Do milestone M3 from PLAN.md.
- Migrations: reading_logs, quotes, posts tables with RLS. A Supabase Storage bucket "quotes" (private, signed URLs) with policies so users write only to their own folder.
- Log screen: choose a book from the Reading shelf (default to the last one), pages or minutes, optional note. Mark-as-finished button moves it to Read and asks for a rating.
- Streak logic in a SQL function using the user's local date; show current and best streak on Profile, plus a simple 12-week calendar heatmap.
- Quote capture: <input type="file" accept="image/*" capture="environment">, crop with react-easy-crop, compress with browser-image-compression, OCR with tesseract.js in a web worker (English), editable text, optional page number.
- Every log, finished book and quote inserts a posts row (kind log | finished | quote).
- Unit tests for the streak function.
```

### M4. Friends and the feed

Users follow each other and see a feed of friends' logs, finished books and quotes, with kudos and comments.

- [ ] User A follows B; B's new log appears at the top of A's feed after a refresh.
- [ ] Kudos toggles instantly and the count is right after a reload.
- [ ] A user who does not follow B cannot fetch B's posts through the API (RLS test).
- [ ] The feed loads 20 items at a time with infinite scroll.
- [ ] Profile pages show a user's stats, recent posts and a Follow button.

```text
Do milestone M4 from PLAN.md.
- Migrations: follows, kudos, comments with RLS; update posts RLS so authors and their followers can read.
- A SQL view or function feed_for(user_id, before_ts, limit) that returns posts from people the user follows plus their own, joined with book title/cover and kudos/comment counts.
- Feed UI with cards per post kind (log, finished, quote image with text), kudos with optimistic update, comment sheet, infinite scroll via TanStack Query.
- Find people by username search; public profile page with stats (books this year, pages this month, streak), recent posts, Follow/Unfollow.
- Seed 3 demo users who follow each other with a few posts, in supabase/seed.sql.
```

### M5. Friend recommendations

From any book page, a user recommends a book to one or more friends with a note. It lands straight on each friend's Want to read shelf, tagged "from Priya", and the sender sees whether they started or finished it.

- [ ] Recommending a book to B adds it to B's Want to read with source friend, and B gets an in-app notification badge.
- [ ] If B already has the book, nothing is duplicated; the rec is still recorded and shown.
- [ ] When B moves the book to Reading or Read, A's "Sent recs" list updates its status.
- [ ] Only mutual followers can recommend to each other.
- [ ] A "recommended" post appears in the sender's feed (can be turned off per rec).

```text
Do milestone M5 from PLAN.md.
- Migration: friend_recs table with RLS (sender and receiver can read; only mutual followers can insert). An AFTER INSERT trigger upserts user_books for the receiver (status want, source friend) without overwriting an existing status. A trigger on user_books keeps friend_recs.status in sync (reading, read).
- UI: "Recommend" button on the book page opening a sheet with multi-select of mutual friends and a note. A notifications bell with unread count (simple notifications table or a query over friend_recs where seen_at is null).
- Shelves: show a "from <name>" chip and the note on books that came from friends. Profile > "Sent recs" list with status.
- Optional posts row of kind recommended.
```

### M6. "For you" recommendation list v1

The core feature. Each user gets a ranked list in two tabs: **Up next** (books already on Want to read, ordered by fit) and **Discover** (books from the catalogue they have not shelved). Each item shows a fit percentage, where it came from, and a one-line reason.

How the ranking works, so it can be explained to users and tuned later:

1. **Taste vector.** A weighted average of the user's book embeddings, normalised: favourites and 5-star books weight 2, 4 stars 1, currently reading or logged 1, want to read 0.5, 1 to 2 stars minus 1. The text of their genres and moods ("I enjoy cozy fantasy, fast-paced thrillers") is embedded and added at weight 1.5, so changing taste settings changes the list immediately.
2. **Base score.** Cosine similarity between the taste vector and each candidate book, via `match_books` and the HNSW index.
3. **Boosts.** +0.15 if a friend recommended it, +0.10 if it came from a saved video import, +0.05 per matching genre subject (max +0.10), +0.05 if two or more people you follow rated it 4 or more.
4. **Filters.** Drop books already read and books the user dismissed; cap any single author at 2 entries in the top 20.
5. **Reasons.** One Gemini call per refresh writes a 12-word reason for each of the top 10, as JSON, cached in `recommendations`. If Gemini fails or the quota is spent, show a template reason ("Similar to The Martian, which you rated 5 stars").

- [ ] A new user who picked fantasy and three fantasy favourites sees mostly fantasy in Discover.
- [ ] Switching genres to thriller in Settings changes the Discover top 10 within 10 seconds.
- [ ] A friend-recommended book ranks above an equally similar book without a rec.
- [ ] Rating a Discover book 1 star removes it and lowers similar books on the next refresh.
- [ ] With `GEMINI_API_KEY` removed, the list still loads with template reasons.
- [ ] Ranking weights live in one config file and have unit tests.

```text
Do milestone M6 from PLAN.md. Read the "How the ranking works" steps in M6 carefully and implement exactly that.
- Migration: recommendations table; SQL function match_books(p_user uuid, p_limit int) using pgvector cosine distance, excluding read and dismissed books.
- Edge Function refresh-recs(user_id): compute the taste vector (weights from supabase/functions/_shared/ranking-config.ts), embed the genres/moods sentence with gte-small, save to profiles.taste_vector, fetch ~200 candidates (Discover) plus all Want to read books (Up next), apply boosts and filters, then call Gemini (model name from an env var, default a Flash-Lite model) once with the top 10 to get JSON reasons; fall back to template reasons on any error. Upsert into recommendations.
- Trigger refresh after shelf changes, ratings, onboarding and taste edits (debounced: at most once per user per 2 minutes; at most one Gemini call per user per day unless the top 10 changed).
- UI: For you tab with Up next and Discover, cards with cover, fit %, source chip (friend, video, taste), reason, and actions Add / Not for me.
- Vitest tests for the scoring and boost logic with fixture vectors.
```

### M7. Import books from Shorts, Reels and screenshots

Users paste a YouTube Short link, upload an Instagram screenshot, or paste a caption. The app finds the books mentioned, matches them to the catalogue, shows how well each fits their taste, and adds the ones they pick with one tap. Instagram does not let apps read Reels, so an Instagram link shows a short prompt to share a screenshot or the caption instead.

| Input | How the books are found | Free-tier cost per import |
| --- | --- | --- |
| YouTube Short URL | YouTube Data API `videos.list` gets title and description; Gemini extracts titles and authors as JSON. If none are found, an optional "Scan the video" button passes the public URL to Gemini video understanding. | 1 YouTube quota unit + 1 to 2 Gemini calls |
| Instagram or TikTok screenshot | Image compressed in the browser, sent to Gemini (vision) to read titles, authors and covers. Tesseract.js text is sent too as a hint. | 1 Gemini call |
| Pasted caption or text | Gemini extracts titles and authors. | 1 Gemini call |

- [ ] A Short whose description lists 5 books returns those 5, each matched to a catalogue book with a cover.
- [ ] A screenshot of a "books like X" Reel returns at least the titles visible on screen.
- [ ] Each found book shows a fit % (cosine similarity mapped to 0 to 100) and a "fits you / not your style" label.
- [ ] Selected books land on Want to read with source video and a link back to the import.
- [ ] An Instagram URL shows the screenshot/caption guidance instead of an error.
- [ ] Unmatched titles are listed with a "search manually" link rather than dropped.
- [ ] Imports are rate-limited to 20 per user per day.

```text
Do milestone M7 from PLAN.md.
- Migrations: imports and import_items tables with RLS.
- Edge Function import-media: input is one of {youtubeUrl} | {imageBase64} | {text}. For YouTube, parse the video id from shorts/ or watch?v= URLs, call videos.list (part=snippet) with GOOGLE_API_KEY, then ask Gemini to extract books. For images, send the image to Gemini as inline data. For text, send it as is. Use a Gemini JSON response schema: [{title, author, confidence}]. Optional deep mode passes the YouTube URL to Gemini as file_data for video understanding.
- For each extracted book, reuse the book-search logic to match (title + author), embed if new, compute fit vs profiles.taste_vector, save import_items.
- Detect instagram.com and tiktok.com URLs on the client and show guidance to share a screenshot or paste the caption.
- UI: an Import screen (also reachable from For you) with three tabs: Link, Screenshot, Text. Results list with checkboxes, fit %, and "Add selected". Show the original link on each imported book.
- Rate limit: 20 imports per user per day, enforced in the function.
- Also register the PWA as a Web Share Target for text and URLs so Android users can share a link straight to the app.
```

### M8. PWA polish, demo data and production deploy

The app installs to a phone home screen, works on slow connections, and is live on Netlify against a hosted Supabase project.

- [ ] Lighthouse PWA and accessibility scores are 90 or more on the deployed site.
- [ ] "Add to Home Screen" works on Android Chrome and iOS Safari, with your icon and name.
- [ ] The app shell loads offline and shows a friendly offline message for data screens.
- [ ] All migrations and functions are deployed to the hosted Supabase project; Google sign-in works on the live URL.
- [ ] All Playwright acceptance tests pass against a preview deploy.
- [ ] A one-page README explains setup, env vars and deploy steps.

```text
Do milestone M8 from PLAN.md.
- Finish vite-plugin-pwa config: manifest (name, short_name, theme colour, 192/512 icons, maskable icon), runtime caching for covers (cache-first, 30 days) and API calls (network-first), offline fallback page, iOS meta tags.
- Add loading skeletons, empty states and error toasts on every screen.
- Write README.md with local setup, env vars table and deploy steps from PLAN.md.
- Give me the exact commands to: link the hosted Supabase project, push migrations (`supabase db push`), deploy functions (`supabase functions deploy`), set secrets (`supabase secrets set`), and run the catalogue seed against production.
- Add a GitHub Actions workflow that runs lint, unit tests and a build on pull requests (free for public repos and within the free minutes for private repos).
```

## Deployment

Deploy the front end to Netlify as a static site and everything else to a hosted Supabase project. Netlify's free plan gives 300 credits a month; each production deploy costs 15, while deploy previews, branch deploys and failed builds cost nothing ([Netlify docs](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)). So work on branches and merge to `main` only when a milestone is done: 10 production deploys a month uses half the budget, leaving roughly 7 GB of bandwidth.

**Supabase (once)**

1. Create a free project at [supabase.com](https://supabase.com), region closest to your users.
2. `supabase link --project-ref <ref>`, then `supabase db push` to apply migrations.
3. `supabase functions deploy` for each function, and `supabase secrets set GEMINI_API_KEY=... GOOGLE_API_KEY=... OPENLIBRARY_USER_AGENT=...`.
4. Set up database webhooks (embed-book on books insert) in the dashboard, or in a migration.
5. Authentication > URL configuration: add the Netlify URL as Site URL and redirect URL.

**Netlify**

1. Push the repo to GitHub (a private repo is fine).
2. Netlify > Add new project > Import from Git > pick the repo. Build command `npm run build`, publish directory `dist` (already in `netlify.toml`).
3. Site configuration > Environment variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Nothing else goes here.
4. Deploy. Check that a refresh on `/shelves` loads (the SPA redirect) and that Google sign-in returns to the live site.
5. Optional: Domain management > add a custom domain; HTTPS is automatic and free.

**Alternatives if Netlify credits run short**

| Host | Free plan | Fit for this app |
| --- | --- | --- |
| [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) | 500 builds a month, 1 build at a time, 20,000 files per site; no stated bandwidth cap | Best backup. Same static build; add a `_redirects` file with `/* /index.html 200`. |
| Vercel Hobby | Free for personal, non-commercial projects | Works with no changes, but the Hobby terms forbid commercial use, so move off it before charging money. |
| GitHub Pages | Free for public repos | Static only and needs a hash router or a 404.html trick for SPA routes. Fine for a demo. |

Supabase stays the backend whichever host you choose, so switching hosts is a 15-minute job.

## Ideas for later

- **Share to socials (planned, not built).** Readers can now save their X, Instagram and
  LinkedIn usernames on Edit profile (`profiles.x_handle`, `instagram_handle`,
  `linkedin_handle`). Next step: a "Share" button on quote photos and on the streak card that
  makes a branded image (quote or streak, cover, @username) and opens the phone's share sheet
  (Web Share API with files), with X intent links as a fallback. Posting through the networks'
  APIs needs app review and paid tiers, so the share sheet comes first.

## Free-tier limits and risks

The free tiers comfortably cover a prototype with a few hundred testers. The two limits most likely to bite first are Supabase pausing an idle project and Gemini's daily request cap.

| Service | Free limit | What hits it first | Mitigation |
| --- | --- | --- | --- |
| [Supabase](https://supabase.com/pricing) | 500 MB database, 1 GB file storage, 5 GB egress, 50,000 monthly active users, 500,000 Edge Function calls, 2 active projects, 50 MB per upload | Quote photos (storage); project pauses after 1 week with no activity | Compress photos to under 500 KB (about 2,000 photos per GB). Keep the project active during testing, or add a free GitHub Actions cron that pings it daily. |
| [Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/) | 300 credits a month: 15 per production deploy, 20 per GB bandwidth, 2 per 10,000 requests | Too many production deploys | Deploy to production once per milestone; previews are free. At 0 credits the site is paused until next month, so switch to Cloudflare Pages if close. |
| Gemini API free tier | Per-model requests per minute and per day, shown in [AI Studio](https://ai.google.dev/gemini-api/docs/rate-limits); Flash-Lite has the most generous quota | Imports and reason-writing during a busy test day | One call per import, one per user per day for reasons, template fallbacks. Model name in an env var so you can switch. Free-tier prompts may be used by Google to improve its products, so never send private user data. |
| Supabase `gte-small` embeddings | No separate fee; counts as Edge Function calls and CPU time | Large backfills timing out | Embed in batches of about 20 books per call. |
| Open Library API | About 1 request a second anonymous, 3 with an identifying User-Agent | Seeding the catalogue | Cache every book in your own DB; seed slowly once. They ask high-traffic commercial apps to use the data dumps instead. |
| Google Books API | Roughly 1,000 requests a day per project by default | Fallback lookups | Use only for missing covers and descriptions; cache results. |
| YouTube Data API | 10,000 quota units a day; `videos.list` costs 1 | Unlikely in a prototype | None needed. |
| Tesseract.js | Runs on the user's device, no limit | Slow on older phones | Run in a web worker; make OCR optional. |

**Risks beyond quotas**

- **Instagram access.** There is no allowed way to read a Reel's content. Screenshot and caption import is the safe route; do not add video downloading.
- **YouTube video understanding terms.** Passing public YouTube URLs to Gemini works but the commercial terms are unclear (see the earlier report). Keep it behind the optional "Scan the video" button.
- **Thin catalogue.** Recommendations can only suggest books already in your DB, which is why M2 seeds about 2,000 popular books. Expand the seed before wider testing.
- **English-only embeddings.** `gte-small` handles English text only. For Hindi or other languages later, switch to a multilingual model such as Gemini embeddings and re-embed.
- **Free tiers change.** Netlify, Google and Supabase have all changed free plans in the last two years. Re-check this table before launch.
- **Privacy.** Reading logs and photos are personal. Keep RLS on every table, keep posts visible to followers only by default, and write a short privacy page before inviting testers.

## Sources

- [Netlify: how credits work](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/) and [Netlify pricing](https://netlify.com/pricing.md)
- [Supabase pricing](https://supabase.com/pricing)
- [Supabase: running AI models in Edge Functions](https://supabase.com/docs/guides/functions/ai-models)
- [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
- [Strava for Readers: market, recommenders, build vs. reuse](https://claude.ai/artifact/9X9C1BByCWquGJM5EBMvQQ) (Open Library, Google Books, YouTube and Instagram findings)
