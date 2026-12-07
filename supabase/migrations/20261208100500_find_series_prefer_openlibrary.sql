-- With Open Library edition data as a second series source: verified series first, then
-- Open Library's list (placed by the editions themselves) before a Gemini guess.
create or replace function public.find_series(p_name text)
returns setof public.series
language sql stable set search_path = public as $$
  select s.*
  from public.series s
  where public.series_key(p_name) <> ''
    and (public.series_key(s.name) = public.series_key(p_name)
      or exists (select 1 from unnest(s.alt_names) n where public.series_key(n) = public.series_key(p_name)))
  order by s.verified desc, (s.source = 'openlibrary') desc,
    (select count(*) from public.book_series bs where bs.series_id = s.id and bs.is_main) desc
  limit 1;
$$;
