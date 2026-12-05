# Social Book: project rules for Claude Code

A "Strava for readers" PWA: log reading, share quote photos, follow friends, send book recs,
import picks from Shorts/Reels/screenshots, and get a ranked "For you" list. The full build
plan is in `PLAN.md`; build one milestone at a time, in order.

## Stack

- Front end: Vite + React 19 + TypeScript (strict), Tailwind CSS v4, small shadcn-style
  components in `src/components/ui`, React Router, TanStack Query, `vite-plugin-pwa`.
- Backend: Supabase (Postgres + pgvector, Auth, Storage, Edge Functions in Deno).
- Embeddings: Supabase built-in `gte-small` (384 dims) inside Edge Functions.
- LLM: Gemini API free tier (Flash-Lite), only from Edge Functions.
- Book data: Open Library, Google Books fallback. Video metadata: YouTube Data API.
- Hosting: Netlify static site (`netlify.toml`, SPA redirect). Cloudflare Pages is the backup.
- Tests: Vitest (`tests/unit`), Playwright (`tests/e2e`). Lint: oxlint. Format: Prettier.
- Supabase CLI is the npm package: always run it as `npx supabase ...`.

## Folder layout

- `src/lib` clients and utils, `src/types` generated DB types, `src/pages` route screens,
  `src/features/<area>` feature code (auth, books, logs, quotes, feed, friends, imports, recs),
  `src/components/ui` shared UI pieces.
- `supabase/migrations` numbered SQL files, `supabase/functions/<name>` Edge Functions,
  `supabase/functions/_shared` helpers, `supabase/seed.sql` demo data.
- `scripts/` one-off node scripts (catalogue seeding).

## Coding rules

- TypeScript strict; no `any` unless commented why. Import app code via `@/`.
- Every DB change is a new numbered migration in `supabase/migrations`
  (`YYYYMMDDHHMMSS_name.sql`). Never edit the schema by hand in the dashboard.
- Row Level Security on every table.
- No secrets in the front end. The browser only gets `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY`. Everything else is a Supabase function secret.
- Never send private user data (logs, notes, quotes) to Gemini.
- Mobile-first layouts; test at 375px wide.
- Before calling a milestone done: `npm run lint`, `npm test`, `npm run build` pass.

## Milestones

- M0 Setup and first deploy
- M1 Sign-in, profile and taste settings
- M2 Book catalogue, search and shelves
- M3 Daily reading log, streaks and quote photos
- M4 Friends and the feed
- M5 Friend recommendations
- M6 "For you" recommendation list v1
- M7 Import books from Shorts, Reels and screenshots
- M8 PWA polish, demo data and production deploy
