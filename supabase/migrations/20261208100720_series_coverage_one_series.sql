-- Coverage report: each shelved book counts for one series only, the best and fullest of those
-- that list it, so the same series stored from two sources is reported once.
create or replace function public.refresh_series_coverage()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_summary jsonb;
begin
  delete from public.series_coverage where true;

  with shelved as (
    select distinct ub.user_id, coalesce(b.dup_of, b.id) as book_id
    from public.user_books ub join public.books b on b.id = ub.book_id
  ), linked as (
    select bs.series_id, bs.book_id,
           case when s.verified then 0 when s.source = 'openlibrary' then 1 else 2 end as rank,
           (select count(*) from public.book_series m where m.series_id = s.id and m.is_main) as size
    from (select distinct book_id from shelved) sb
    join public.book_series bs on bs.book_id = sb.book_id
    join public.series s on s.id = bs.series_id
  ), chosen as (
    -- One series per shelved book: verified first, then Open Library's (series printed on the
    -- editions), then a Gemini list; among equals the one with most numbered volumes.
    select distinct on (book_id) series_id, book_id from linked order by book_id, rank, size desc
  ), per_series as (
    select c.series_id, count(distinct sh.user_id)::int as readers
    from chosen c join shelved sh on sh.book_id = c.book_id
    group by c.series_id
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
