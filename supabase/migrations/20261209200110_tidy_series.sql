-- tidy_series: one main volume per place, and only real volumes count as main. Catalogue records
-- that are graphic novels, box sets, "Volume 11-19" collections, "Untitled #8" placeholders or
-- translations ("Gregs Tagebuch 17") stay linked but outside the main run; where two records
-- share a place, the English, non-Hardcover-only, most-read one is the main volume. A verified
-- Wikidata twin decides side volumes (reconcile_series_main) and the planned count.
create or replace function public.tidy_series(p_series uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; m int;
begin
  update public.book_series bs set is_main = false
  from public.books b
  where b.id = bs.book_id and bs.is_main and (p_series is null or bs.series_id = p_series)
    and (b.title ~* '(graphic novel|\mcollection\M|box ?set|books? set|\muntitled\M|volumes? \d+ ?[-–] ?\d+|\[)'
         or b.title ~ '[^\x01-\x7F’‘“”–—éèêáàâíóöüñç]');
  get diagnostics m = row_count; n := n + m;

  with ranked as (
    select bs.series_id, bs.book_id,
           row_number() over (partition by bs.series_id, bs.position
                              order by (b.ol_work_key like 'hc:%'), b.popularity desc, b.created_at) as rn
    from public.book_series bs join public.books b on b.id = bs.book_id
    where bs.is_main and bs.position is not null and (p_series is null or bs.series_id = p_series)
  )
  update public.book_series bs set is_main = false
  from ranked r where r.rn > 1 and bs.series_id = r.series_id and bs.book_id = r.book_id;
  get diagnostics m = row_count; n := n + m;

  n := n + public.reconcile_series_main(p_series);

  update public.series s set planned_volumes = w.planned_volumes
  from public.series w
  where (p_series is null or s.id = p_series) and w.id <> s.id
    and w.source = 'wikidata' and w.verified and w.planned_volumes is not null
    and s.planned_volumes is distinct from w.planned_volumes
    and public.series_key(w.name) = public.series_key(s.name)
    and (select count(*) from public.book_series a join public.book_series b2 on b2.book_id = a.book_id
         where a.series_id = s.id and b2.series_id = w.id and a.is_main and b2.is_main) >= 2;
  return n;
end;
$$;
revoke all on function public.tidy_series(uuid) from public, anon, authenticated;
grant execute on function public.tidy_series(uuid) to service_role;

select public.tidy_series();
