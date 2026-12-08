-- Series lists must count main volumes only, once each. Harry Potter showed 9 volumes: The
-- Cursed Child (a play script, which Wikidata lists outside the main seven) and a second record
-- of it from Hardcover titled "... Parts One & Two by J.K. Rowling".

-- A title compared without "by <Author Name>", "Parts One & Two", a leading "8. " or punctuation.
create or replace function public.volume_title_key(p_title text)
returns text language sql immutable as $$
  select regexp_replace(lower(
    regexp_replace(regexp_replace(regexp_replace(p_title,
      '^\s*#?\d{1,3}\s*[.:)-]\s+', ''),
      '\s+by\s+[A-Z][[:alnum:].''-]*(\s+[A-Z][[:alnum:].''-]*){1,3}\s*$', ''),
      '\s*[-–—:,]\s*parts? (one|1)\s*(&|and)\s*(two|2)\M.*$', '', 'i')),
    '[^a-z0-9]+', '', 'g')
$$;

-- A verified Wikidata series decides what is a main volume for every other list of the same
-- series (same name and at least two books in common): a book it lists outside the numbered
-- run is not a main volume anywhere.
create or replace function public.reconcile_series_main(p_series uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.book_series x set is_main = false
  from public.series s, public.series w, public.book_series wl
  where x.series_id = s.id and (p_series is null or s.id = p_series)
    and x.is_main
    and w.id <> s.id and w.source = 'wikidata' and w.verified
    and public.series_key(w.name) = public.series_key(s.name)
    and wl.series_id = w.id and wl.book_id = x.book_id and not wl.is_main
    and (select count(*) from public.book_series a join public.book_series b2 on b2.book_id = a.book_id
         where a.series_id = s.id and b2.series_id = w.id) >= 2;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.reconcile_series_main(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_series_main(uuid) to service_role;

-- One record per volume within a series: the same place and title twice keeps the record that
-- did not come from Hardcover (or the older one), and a Hardcover-only copy becomes a duplicate.
with v as (
  select bs.series_id, bs.book_id, bs.position, b.ol_work_key, b.created_at,
         public.volume_title_key(b.title) as k
  from public.book_series bs join public.books b on b.id = bs.book_id
), ranked as (
  select v.*, first_value(book_id) over w as keep_id,
         row_number() over w as rn
  from v
  window w as (partition by series_id, coalesce(position, -1), k
               order by (ol_work_key like 'hc:%'), created_at)
), extra as (
  select * from ranked where rn > 1 and keep_id <> book_id
), marked as (
  update public.books b set dup_of = e.keep_id
  from extra e where b.id = e.book_id and b.ol_work_key like 'hc:%' and b.dup_of is null
  returning b.id
)
delete from public.book_series bs using extra e
where bs.series_id = e.series_id and bs.book_id = e.book_id;

-- Hardcover titles with the writer's name in them.
update public.books set title = regexp_replace(title,
  '\s+by\s+[A-Z][[:alnum:].''-]*(\s+[A-Z][[:alnum:].''-]*){1,3}\s*$', '')
where ol_work_key like 'hc:%' and title ~ '\s+by\s+[A-Z][[:alnum:].''-]*(\s+[A-Z][[:alnum:].''-]*){1,3}\s*$';

select public.reconcile_series_main();
