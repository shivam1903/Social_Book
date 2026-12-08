-- One series, in reading order, for the series page.
create or replace function public.series_detail(p_series uuid)
returns table (series_name text, verified boolean, status text, book_position numeric,
               position_label text, book jsonb)
language sql stable set search_path = public as $$
  select s.name, s.verified, s.status, bs.position, bs.position_label,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors,
                            'cover_url', b.cover_url, 'first_published', b.first_published)
  from public.series s
  join public.book_series bs on bs.series_id = s.id and bs.is_main
  join public.books b on b.id = coalesce((select d.dup_of from public.books d where d.id = bs.book_id), bs.book_id)
  where s.id = p_series
  order by bs.position nulls last, b.first_published nulls last;
$$;
revoke all on function public.series_detail(uuid) from public, anon;
grant execute on function public.series_detail(uuid) to authenticated;

-- "Next in your series": for each series where you've read a book, the first main volume
-- after the furthest one you've read that isn't on any of your shelves. Most recent reads first.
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
    join public.book_series bs on bs.book_id in (b.id, b.dup_of) and bs.is_main and bs.position is not null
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
      where x.series_id = r.series_id and x.is_main and x.position > r.position
        and not b.junk
      order by x.position limit 1
    ) n
  )
  select s.id, s.name, n.position,
         (select count(*)::int from public.book_series x where x.series_id = s.id and x.is_main),
         n.after_title,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
  from nxt n
  join public.series s on s.id = n.series_id
  join public.books b on b.id = n.book_id
  where not exists (select 1 from mine m where m.book_id = n.book_id)
  order by s.verified desc, n.at desc
  limit p_limit;
$$;
revoke all on function public.next_in_series(int) from public, anon;
grant execute on function public.next_in_series(int) to authenticated;
