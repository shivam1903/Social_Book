-- Keep the old match on the credited names stored on each book as well, so nothing found
-- before is lost (a secondary credit whose Open Library author record is missing, like
-- Lethal White under Rowling), except on anthologies (more than three credited authors).

create or replace function public.author_books(p_query text, p_limit int default 100)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  with linked as (
    select book_id as id
    from public.author_credits(array(select id from public.match_authors(p_query)))
  ),
  by_name as (
    select b.id
    from public.books b
    where b.search @@ plainto_tsquery('simple', p_query)
      and b.dup_of is null and not b.junk
      and (select count(*) from public.book_authors ba where ba.book_id = b.id) <= 3
      and exists (
        select 1 from unnest(b.authors) a
        where (select bool_and(lower(a) like '%' || w || '%') from unnest(public.query_words(p_query)) w)
      )
  )
  select b.*
  from public.books b
  where length(trim(p_query)) >= 4
    and cardinality(public.query_words(p_query)) >= 1
    and b.id in (select id from linked union select id from by_name)
    and b.dup_of is null and not b.junk
  order by b.popularity desc
  limit least(coalesce(p_limit, 100), 200);
$$;

create or replace function public.books_by_author(p_name text, p_limit int default 200)
returns table (id uuid, title text, authors text[])
language sql stable set search_path = public as $$
  with main as (
    select a.id from public.authors a where a.name ilike '%' || trim(p_name) || '%'
  ),
  ids as (
    select id from main
    union all
    select a.id from public.authors a
    where not exists (select 1 from main)
      and exists (select 1 from unnest(a.alt_names) n where n ilike '%' || trim(p_name) || '%')
  ),
  linked as (
    select book_id as id from public.author_credits(array(select id from ids))
  ),
  by_name as (
    select b.id from public.books b
    where exists (select 1 from unnest(b.authors) a where a ilike '%' || trim(p_name) || '%')
      and (select count(*) from public.book_authors ba where ba.book_id = b.id) <= 3
  )
  select b.id, b.title, b.authors
  from public.books b
  where length(trim(p_name)) >= 3
    and b.id in (select id from linked union select id from by_name)
    and b.dup_of is null and not b.junk
  order by b.popularity desc
  limit least(coalesce(p_limit, 200), 500);
$$;
