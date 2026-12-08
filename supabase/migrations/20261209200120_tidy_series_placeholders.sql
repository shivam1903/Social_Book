-- tidy_series also stops counting announced, untitled volumes as planned (Thursday Murder Club
-- listed 6 with 5 published, so lookups thought it incomplete).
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

  -- An announced, untitled volume ("Untitled #6") is not counted as planned until it has a title.
  update public.series s set planned_volumes = s.planned_volumes - u.k
  from (select bs.series_id, count(distinct bs.position)::int as k
        from public.book_series bs join public.books b on b.id = bs.book_id
        where b.title ~* '\muntitled\M' and bs.position = trunc(bs.position)
          and (p_series is null or bs.series_id = p_series)
          and not exists (select 1 from public.book_series o where o.series_id = bs.series_id
                          and o.position = bs.position and o.is_main)
        group by bs.series_id) u
  join public.series s2 on s2.id = u.series_id
  where s.id = u.series_id and s.source <> 'wikidata' and s.planned_volumes > u.k;
  return n;
end;
$$;

select public.tidy_series();
