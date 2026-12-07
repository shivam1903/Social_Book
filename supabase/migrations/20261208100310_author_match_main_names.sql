-- Open Library's other names are noisy (Henry Patterson, who writes as Jack Higgins, lists
-- "Jeffrey Archer"), so an author's main name wins: other names are used only when no main
-- name matches. Co-author credits count only on books with at most three credited authors,
-- so anthologies don't put every contributor's collection under each name.

create or replace function public.match_authors(p_query text)
returns table (id uuid)
language sql stable set search_path = public as $$
  with cand as (
    select a.id, a.name, a.alt_names
    from public.authors a
    where cardinality(public.query_words(p_query)) >= 1
      and a.search @@ plainto_tsquery('simple', p_query)
  ),
  by_main as (
    select c.id from cand c
    where (select bool_and(lower(c.name) like '%' || w || '%') from unnest(public.query_words(p_query)) w)
  )
  select id from by_main
  union all
  select c.id from cand c
  where not exists (select 1 from by_main)
    and exists (
      select 1 from unnest(c.alt_names) n
      where (select bool_and(lower(n) like '%' || w || '%') from unnest(public.query_words(p_query)) w)
    )
$$;

-- Credits that count as "a book by this author".
create or replace function public.author_credits(p_author_ids uuid[])
returns table (book_id uuid)
language sql stable set search_path = public as $$
  select distinct coalesce(b.dup_of, b.id)
  from public.book_authors ba
  join public.books b on b.id = ba.book_id
  where ba.author_id = any(p_author_ids)
    and (ba.role = 'author'
      or (ba.role = 'co_author'
          and (select count(*) from public.book_authors x where x.book_id = ba.book_id) <= 3))
$$;
revoke all on function public.author_credits(uuid[]) from public, anon;
grant execute on function public.author_credits(uuid[]) to authenticated, service_role;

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
      and not exists (select 1 from public.book_authors ba where ba.book_id = b.id)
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
  )
  select b.id, b.title, b.authors
  from public.books b
  where length(trim(p_name)) >= 3
    and b.id in (select id from linked union select id from by_name)
    and b.dup_of is null and not b.junk
  order by b.popularity desc
  limit least(coalesce(p_limit, 200), 500);
$$;
