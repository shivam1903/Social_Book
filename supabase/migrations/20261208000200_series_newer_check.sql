-- When the series-books function last looked for volumes newer than its list (checked monthly).
alter table public.series_cache add column newer_checked_at timestamptz;
