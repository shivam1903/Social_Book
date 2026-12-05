-- Faster ways to add past reads: shelf photos, whole series, read dates and reviews.

alter type public.book_source add value if not exists 'photo';
alter type public.book_source add value if not exists 'series';
alter type public.import_kind add value if not exists 'shelf';

-- When a past read happened: an exact day, a month, or a date range. started_at/finished_at
-- hold the bounds (a month is its first and last day); null means "don't remember".
alter table public.user_books
  add column read_precision text check (read_precision in ('day', 'month', 'range')),
  add column review text check (char_length(review) <= 4000);

-- The dates trigger used to stamp now() on every move to "read". Keep that for live
-- finishes, but let callers set past dates, and drop the precision when dates are cleared.
create or replace function public.user_books_dates()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.status = 'reading' and new.started_at is null then new.started_at = now(); end if;
  if new.status = 'read' and new.finished_at is null then new.finished_at = now(); end if;
  if new.status <> 'read' then new.finished_at = null; new.read_precision = null; end if;
  if new.started_at is not null and new.finished_at is not null and new.started_at > new.finished_at then
    new.started_at = new.finished_at;
  end if;
  return new;
end;
$$;

-- Book lists for named series, filled by the series-books function (public data only).
create table public.series_cache (
  key text primary key,
  name text not null,
  author text,
  books jsonb not null default '[]',   -- [{position, title, book_id}]
  created_at timestamptz not null default now()
);
alter table public.series_cache enable row level security;
create policy "series_cache: signed-in read" on public.series_cache for select to authenticated using (true);
grant select on public.series_cache to authenticated;
grant all on public.series_cache to service_role;
