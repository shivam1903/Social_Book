-- Milestone feed posts (streak days and books read), and a flag for sample readers.
-- The enum value is added on its own so the next migration can use it.
alter type public.post_kind add value if not exists 'milestone';

-- Sample readers (seeded demo accounts, emails @demo.socialbook.invalid) are flagged so they
-- are easy to find and delete. Only the service role sets this.
alter table public.profiles add column if not exists is_demo boolean not null default false;
