-- Keeping series complete without anyone watching:
--   * catalog_misses: what people looked for and we did not have (search text only, no user ids).
--   * series_checked: shelved books already checked for a series, so the gap filler moves on.
--   * series_coverage + coverage_reports: a weekly report of the series our readers have, and gaps.
--   * maintenance_runs: when each job last ran (the series-maintenance function runs each at most
--     once per period, so calling it more often does nothing).
--   * pg_cron jobs that call series-maintenance and refresh the report.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.catalog_misses (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('book', 'series', 'import')),
  query text not null check (length(query) between 2 and 200),  -- normalised search text
  author text check (length(author) <= 120),                    -- author guess, if one came with it
  reason text,                                                  -- 'no_results', 'unavailable', ...
  times_seen int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  attempts int not null default 0,
  last_tried_at timestamptz,
  resolved_at timestamptz,
  resolved_book_id uuid references public.books (id) on delete set null,
  resolved_series_id uuid references public.series (id) on delete set null,
  note text,                                                    -- e.g. 'over size cap'
  unique (kind, query)
);
create index catalog_misses_open on public.catalog_misses (last_tried_at nulls first) where resolved_at is null;

create table public.series_checked (
  book_id uuid primary key references public.books (id) on delete cascade,
  checked_at timestamptz not null default now(),
  result text not null                                          -- 'linked', 'none', 'missing: ...'
);

create table public.series_coverage (
  series_id uuid primary key references public.series (id) on delete cascade,
  name text not null,
  source public.data_source not null,
  readers int not null,
  have int not null,
  planned int,
  missing_positions int[] not null default '{}',
  computed_at timestamptz not null default now()
);

create table public.coverage_reports (
  id bigint generated always as identity primary key,
  computed_at timestamptz not null default now(),
  summary jsonb not null
);

create table public.maintenance_runs (
  job text primary key,
  last_run_at timestamptz,
  last_result jsonb
);

-- Service role only: RLS on with no policies for other roles.
alter table public.catalog_misses enable row level security;
alter table public.series_checked enable row level security;
alter table public.series_coverage enable row level security;
alter table public.coverage_reports enable row level security;
alter table public.maintenance_runs enable row level security;
revoke all on public.catalog_misses, public.series_checked, public.series_coverage,
  public.coverage_reports, public.maintenance_runs from anon, authenticated;
grant all on public.catalog_misses, public.series_checked, public.series_coverage,
  public.coverage_reports, public.maintenance_runs to service_role;

-- Record a miss: the same text again only bumps the count.
create or replace function public.log_catalog_miss(p_kind text, p_query text, p_author text default null, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.catalog_misses as m (kind, query, author, reason)
  select p_kind, q, nullif(left(btrim(p_author), 120), ''), left(p_reason, 40)
  from (select left(btrim(regexp_replace(lower(p_query), '\s+', ' ', 'g'), ' .,;:!?"''“”‘’'), 200) as q) s
  where length(q) >= 2
  on conflict (kind, query) do update
    set times_seen = m.times_seen + 1,
        last_seen = now(),
        author = coalesce(m.author, excluded.author),
        reason = coalesce(excluded.reason, m.reason)
$$;
revoke all on function public.log_catalog_miss(text, text, text, text) from public, anon, authenticated;
grant execute on function public.log_catalog_miss(text, text, text, text) to service_role;

-- Weekly report: every series that holds a book someone has shelved, how much of it we have,
-- and which whole-number places are missing. Gemini-only lists count only for books that are in
-- no better series.
create or replace function public.refresh_series_coverage()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_summary jsonb;
begin
  delete from public.series_coverage where true;

  with shelved as (
    select coalesce(b.dup_of, b.id) as book_id, count(distinct ub.user_id) as readers
    from public.user_books ub join public.books b on b.id = ub.book_id
    group by 1
  ), linked as (
    select bs.series_id, s.source, sh.book_id, sh.readers
    from shelved sh
    join public.book_series bs on bs.book_id = sh.book_id
    join public.series s on s.id = bs.series_id
  ), chosen as (
    select l.* from linked l
    where l.source <> 'gemini'
       or not exists (select 1 from linked o where o.book_id = l.book_id and o.source <> 'gemini')
  ), per_series as (
    select series_id, sum(readers)::int as readers from chosen group by series_id
  )
  insert into public.series_coverage (series_id, name, source, readers, have, planned, missing_positions)
  select s.id, s.name, s.source, p.readers,
         (select count(*) from public.book_series bs where bs.series_id = s.id and bs.is_main)::int,
         s.planned_volumes,
         coalesce((
           select array_agg(n order by n)
           from generate_series(1, least(coalesce(s.planned_volumes, 0), 200)) n
           where not exists (
             select 1 from public.book_series bs
             where bs.series_id = s.id and bs.position = n)
         ), '{}')
  from per_series p join public.series s on s.id = p.series_id;

  select jsonb_build_object(
    'series_with_readers', (select count(*) from public.series_coverage),
    'complete', (select count(*) from public.series_coverage where cardinality(missing_positions) = 0 and planned is not null),
    'incomplete', (select count(*) from public.series_coverage where cardinality(missing_positions) > 0),
    'no_planned_count', (select count(*) from public.series_coverage where planned is null),
    'missing_volumes', (select coalesce(sum(cardinality(missing_positions)), 0) from public.series_coverage),
    'worst', (select coalesce(jsonb_agg(x), '[]') from (
                select name, readers, have, planned, missing_positions
                from public.series_coverage where cardinality(missing_positions) > 0
                order by readers desc, cardinality(missing_positions) desc limit 20) x),
    'shelved_books', (select count(distinct coalesce(b.dup_of, b.id)) from public.user_books ub join public.books b on b.id = ub.book_id),
    'shelved_books_unchecked', (
       select count(*) from (
         select distinct coalesce(b.dup_of, b.id) as id
         from public.user_books ub join public.books b on b.id = ub.book_id) sb
       where not exists (select 1 from public.book_series bs where bs.book_id = sb.id)
         and not exists (select 1 from public.series_checked c where c.book_id = sb.id)),
    'misses_open', (select count(*) from public.catalog_misses where resolved_at is null),
    'misses_open_by_kind', (select coalesce(jsonb_object_agg(kind, n), '{}') from (
         select kind, count(*) n from public.catalog_misses where resolved_at is null group by kind) k),
    'misses_new_this_week', (select count(*) from public.catalog_misses where first_seen > now() - interval '7 days'),
    'misses_resolved_this_week', (select count(*) from public.catalog_misses where resolved_at > now() - interval '7 days'),
    'top_open_misses', (select coalesce(jsonb_agg(x), '[]') from (
         select kind, query, times_seen from public.catalog_misses where resolved_at is null
         order by times_seen desc, last_seen desc limit 20) x),
    'database_mb', public.database_size_mb()
  ) into v_summary;

  insert into public.coverage_reports (summary) values (v_summary);
  delete from public.coverage_reports where computed_at < now() - interval '180 days';
  return v_summary;
end;
$$;
revoke all on function public.refresh_series_coverage() from public, anon, authenticated;
grant execute on function public.refresh_series_coverage() to service_role;

-- Shelved books with no series link that the gap filler has not looked at (or not for 90 days).
create or replace function public.series_gap_candidates(p_limit int default 25)
returns table (book_id uuid, ol_work_key text, title text, authors text[])
language sql stable security definer set search_path = public as $$
  select b.id, b.ol_work_key, b.title, b.authors
  from (select coalesce(b0.dup_of, b0.id) as id, count(*) as n
        from public.user_books ub join public.books b0 on b0.id = ub.book_id group by 1) sb
  join public.books b on b.id = sb.id
  left join public.series_checked c on c.book_id = b.id
  where not exists (select 1 from public.book_series bs where bs.book_id = b.id)
    and (c.book_id is null or c.checked_at < now() - interval '90 days')
  order by c.checked_at nulls first, sb.n desc
  limit p_limit
$$;
revoke all on function public.series_gap_candidates(int) from public, anon, authenticated;
grant execute on function public.series_gap_candidates(int) to service_role;

-- Series our readers have whose newest volumes were last looked for over 30 days ago.
create or replace function public.series_release_candidates(p_limit int default 30)
returns table (series_id uuid, name text, author text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, a.name
  from public.series_coverage sc
  join public.series s on s.id = sc.series_id
  left join public.authors a on a.id = s.primary_author_id
  where s.newer_checked_at is null or s.newer_checked_at < now() - interval '30 days'
  order by s.newer_checked_at nulls first, sc.readers desc
  limit p_limit
$$;
revoke all on function public.series_release_candidates(int) from public, anon, authenticated;
grant execute on function public.series_release_candidates(int) to service_role;

-- Schedules (UTC). The function needs no key: each job runs at most once per period.
select cron.schedule('series-misses-weekly', '30 2 * * 1', $job$
  select net.http_post(
    url := 'https://wmzxcghxqfsqvtxvlcqt.supabase.co/functions/v1/series-maintenance',
    body := '{"job":"misses"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 150000)
$job$);
select cron.schedule('series-coverage-weekly', '30 3 * * 1', $job$ select public.refresh_series_coverage() $job$);
select cron.schedule('series-gaps-daily', '0 4 * * *', $job$
  select net.http_post(
    url := 'https://wmzxcghxqfsqvtxvlcqt.supabase.co/functions/v1/series-maintenance',
    body := '{"job":"gaps"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 150000)
$job$);
select cron.schedule('series-new-releases-daily', '0 5 * * *', $job$
  select net.http_post(
    url := 'https://wmzxcghxqfsqvtxvlcqt.supabase.co/functions/v1/series-maintenance',
    body := '{"job":"new-releases"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 150000)
$job$);
-- pg_net keeps every response; keep a week of them.
select cron.schedule('net-responses-cleanup', '0 6 * * *', $job$
  delete from net._http_response where created < now() - interval '7 days'
$job$);
