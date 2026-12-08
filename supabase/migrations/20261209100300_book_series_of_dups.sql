-- A series can be linked to another record of the same book (one whose dup_of points here):
-- find it from the main record too.
create or replace function public.book_series_of(p_book uuid)
returns table (series_id uuid, series_name text, series_position numeric, total int, next_book_id uuid, verified boolean)
language sql stable set search_path = public as $$
  with recs as (
    select b.id from public.books b where b.id = p_book
    union select b.dup_of from public.books b where b.id = p_book and b.dup_of is not null
    union select d.id from public.books d where d.dup_of = p_book
  )
  select distinct on (s.id) s.id, s.name, bs.position,
    (select count(*)::int from public.book_series x where x.series_id = s.id and x.is_main),
    (select x.book_id from public.book_series x
      where x.series_id = s.id and x.is_main and x.position > bs.position
      order by x.position limit 1),
    s.verified
  from public.book_series bs
  join public.series s on s.id = bs.series_id
  where bs.book_id in (select id from recs)
  order by s.id, bs.is_main desc;
$$;
