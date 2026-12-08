-- When a series was last compared with Hardcover's list (the gap filler goes through them in turn).
alter table public.series add column hardcover_checked_at timestamptz;
