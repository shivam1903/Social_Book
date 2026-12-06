# Social Book

A "Strava for readers" PWA: log what you read each day, keep a streak, share quote photos,
follow friends, send each other books, pull book picks out of YouTube Shorts / Instagram
screenshots, and get a ranked **For you** list that learns your taste.

Built with Vite + React + TypeScript on the front end and Supabase (Postgres + pgvector,
Auth, Storage, Edge Functions) on the back end. Everything runs on free tiers.
The full build plan is in [PLAN.md](PLAN.md); project rules for Claude Code are in [CLAUDE.md](CLAUDE.md).

## Features

| Area            | What it does                                                                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in & taste | Email magic link (Google optional), username, genres and moods, 3–5 favourite books. Editable any time under Profile > Edit taste.                                                                                                      |
| Books & shelves | Search ~2,000 cached books instantly, falling back to Open Library. Want to read / Reading / Read, 1–5 stars.                                                                                                                           |
| Log & streaks   | Log pages or minutes in 3 taps, streak in your own time zone, 12-week heatmap.                                                                                                                                                          |
| Quote photos    | Snap a page, crop, auto-compress under 500 KB, optional on-device text scan (Tesseract.js).                                                                                                                                             |
| Friends & feed  | Follow by username; follower-only feed of logs, finished books and quotes, with kudos and comments.                                                                                                                                     |
| Friend recs     | Recommend a book to mutual friends; it lands on their Want to read with "from <name>"; you see when they start or finish it.                                                                                                            |
| For you         | Up next (your Want to read, ranked) and Discover (new books). Taste vector from your shelves + genres, boosted by friend recs, video imports and friends' 4–5 star ratings. Gemini writes the reasons; templates when it's unavailable. |
| Import          | Paste a YouTube Shorts link, upload a screenshot (Instagram, TikTok…), or paste a caption; Gemini finds the books, the app matches and scores them, add the ones you want. Android users can share straight into the app.               |

## Local setup

Requires Node 20+.

```bash
npm install
cp .env.example .env.local   # then fill it in (below)
npm run dev                  # http://localhost:5173
```

There is no local database: development uses the hosted Supabase project (free tier, no Docker).

### Environment variables

| Variable                                                          | Where                       | What                                                                                                                                                                      |
| ----------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`                                               | `.env.local`, Netlify       | Supabase > Project Settings > API > Project URL                                                                                                                           |
| `VITE_SUPABASE_ANON_KEY`                                          | `.env.local`, Netlify       | The publishable (anon) key. Safe in the browser; RLS protects data.                                                                                                       |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | `.env.local` only           | Used by seed scripts and tests. **Never** put the secret key in Netlify or the front end.                                                                                 |
| `GEMINI_API_KEY`                                                  | Supabase secret             | [Google AI Studio](https://aistudio.google.com) > Get API key. Powers imports and For you reasons.                                                                        |
| `GEMINI_MODEL`                                                    | Supabase secret (optional)  | Defaults to `gemini-3.5-flash-lite`.                                                                                                                                      |
| `OPENLIBRARY_USER_AGENT`                                          | Supabase secret             | `SocialBook/0.1 (+your contact URL)`                                                                                                                                      |
| `GOOGLE_BOOKS_API_KEY`, `YOUTUBE_API_KEY`                         | Supabase secrets (optional) | Separate keys for Google Books and YouTube Data API v3; either falls back to `GOOGLE_API_KEY`.                                                                            |
| `GOOGLE_API_KEY`                                                  | Supabase secret (optional)  | Google Cloud key with Books API + YouTube Data API v3. Adds YouTube descriptions and Google Books covers; without it imports use the video title and Gemini's video scan. |

Set Supabase secrets with:

```bash
npx supabase secrets set GEMINI_API_KEY=... OPENLIBRARY_USER_AGENT="SocialBook/0.1 (+https://github.com/you/repo)"
```

## Database and functions

```bash
npx supabase login
npx supabase link --project-ref <your-ref>
npx supabase db push --remote                 # apply supabase/migrations
npx supabase functions deploy book-search embed-book refresh-recs import-media --use-api
npx supabase config push                      # auth redirect URLs from supabase/config.jsonc
node --env-file=.env.local scripts/seed-catalog.ts   # ~2,000 books across 20 genres, embedded
node --env-file=.env.local scripts/seed-demo.ts      # 3 demo readers who follow each other
```

## Tests

```bash
npm run lint
npm test          # Vitest unit tests (ranking, streak heatmap, link parsing…)
npm run test:db   # integration checks against Supabase: RLS, triggers, feed, recs
npm run e2e       # Playwright, phone viewport, real sign-in via magic link
```

`test:db` and `e2e` create throwaway users with the secret key and delete them afterwards.

## Deploy (Netlify)

1. Push to GitHub.
2. Netlify > Add new project > Import from Git > pick the repo. Build settings come from `netlify.toml`.
3. Site configuration > Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Nothing else.
4. Deploy, then add the Netlify URL to Supabase > Authentication > URL configuration (Site URL and redirect URLs),
   or add it to `auth.additional_redirect_urls` in `supabase/config.jsonc` and run `npx supabase config push`.
5. Each production deploy costs 15 of Netlify's 300 free monthly credits; deploy previews are free.

Backup host: Cloudflare Pages (same build; `netlify.toml`'s redirect becomes a `_redirects` file with `/* /index.html 200`).

## Free-tier notes

- Supabase pauses a free project after a week without traffic. `.github/workflows/keep-alive.yml` pings it daily once you add the two repo secrets it names.
- Gemini free tier is rate limited: imports are capped at 20 per user per day and reasons are written at most once a day per user.
- Open Library is slow (4–12 s); search answers from the local catalogue first and caches every new book.
