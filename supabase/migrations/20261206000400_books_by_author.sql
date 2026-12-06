-- Every canonical book by an author (matched on any credited name containing p_name), for
-- matching series volumes whose titles are spelled differently across catalogues
-- ("Raavana: Enemy of Aryavarta" is "Raavan" here). Used by the series-books function.
create or replace function public.books_by_author(p_name text, p_limit int default 200)
returns table (id uuid, title text, authors text[])
language sql stable set search_path = public as $$
  select b.id, b.title, b.authors
  from public.books b
  where length(trim(p_name)) >= 3
    and b.dup_of is null and not b.junk
    and exists (select 1 from unnest(b.authors) a where a ilike '%' || trim(p_name) || '%')
  order by b.popularity desc
  limit least(coalesce(p_limit, 200), 500);
$$;
revoke all on function public.books_by_author(text, int) from public, anon;
grant execute on function public.books_by_author(text, int) to authenticated, service_role;
