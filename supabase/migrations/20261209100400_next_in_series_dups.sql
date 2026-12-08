-- Next in your series: also count a read whose series is linked to another record of the book.
create or replace function public.next_in_series(p_limit int default 10)
returns table (series_id uuid, series_name text, series_position numeric, total int,
               after_title text, book jsonb)
language sql stable set search_path = public as $$
  with mine as (
    select ub.book_id, ub.status, coalesce(ub.finished_at, ub.updated_at) as at
    from public.user_books ub where ub.user_id = auth.uid()
  ),
  read_in as (
    select distinct on (bs.series_id) bs.series_id, bs.position, b.title, m.at
    from mine m
    join public.books b on b.id = m.book_id
    join public.books d on d.id = b.id or d.id = b.dup_of or d.dup_of = b.id
    join public.book_series bs on bs.book_id = d.id and bs.is_main and bs.position is not null
    join public.series s on s.id = bs.series_id and s.verified
    where m.status = 'read'
    order by bs.series_id, bs.position desc
  ),
  nxt as (
    select r.series_id, r.title as after_title, r.at, n.position, n.book_id
    from read_in r
    cross join lateral (
      select x.position, coalesce(b.dup_of, b.id) as book_id
      from public.book_series x
      join public.books b on b.id = x.book_id
      where x.series_id = r.series_id and x.is_main and x.position > r.position and not b.junk
      order by x.position limit 1
    ) n
    where not exists (select 1 from mine m where m.book_id = n.book_id)
  ),
  one as (
    select distinct on (n.book_id) n.*,
           (select count(*)::int from public.book_series x where x.series_id = n.series_id and x.is_main) as total
    from nxt n
    order by n.book_id, n.at desc
  )
  select s.id, s.name, o.position, o.total, o.after_title,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
  from one o
  join public.series s on s.id = o.series_id
  join public.books b on b.id = o.book_id
  order by o.at desc
  limit p_limit;
$$;
