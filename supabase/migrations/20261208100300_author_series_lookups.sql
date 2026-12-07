-- Author and series lookups on the new tables (authors, book_authors, series, book_series).
-- Same signatures and result shapes as before, so the app and series-books need no change to
-- keep working. Books not yet linked in book_authors (added after the backfill, or with no
-- Open Library author) are still found by the old name match.

-- Words of a query, lower-cased, at least two characters each.
create or replace function public.query_words(p text)
returns text[] language sql immutable parallel safe as $$
  select coalesce(array_agg(w), '{}')
  from regexp_split_to_table(lower(trim(coalesce(p, ''))), '[^[:alnum:]]+') w
  where length(w) >= 2
$$;

-- Authors whose name or any other name contains every word of the query.
create or replace function public.match_authors(p_query text)
returns table (id uuid)
language sql stable set search_path = public as $$
  select a.id
  from public.authors a
  where cardinality(public.query_words(p_query)) >= 1
    and a.search @@ plainto_tsquery('simple', p_query)
    and exists (
      select 1 from unnest(array[a.name] || a.alt_names) n
      where (select bool_and(lower(n) like '%' || w || '%') from unnest(public.query_words(p_query)) w)
    )
$$;
revoke all on function public.match_authors(text) from public, anon;
grant execute on function public.match_authors(text) to authenticated, service_role;

-- "Jeffrey Archer" in the search box: every book by that author, not just the top 12 matches.
create or replace function public.author_books(p_query text, p_limit int default 100)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  with linked as (
    -- Records linked to the author; a duplicate record counts as its canonical book.
    select distinct coalesce(b.dup_of, b.id) as id
    from public.match_authors(p_query) m
    join public.book_authors ba on ba.author_id = m.id and ba.role in ('author', 'co_author')
    join public.books b on b.id = ba.book_id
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
revoke all on function public.author_books(text, int) from public, anon;
grant execute on function public.author_books(text, int) to authenticated, service_role;

-- Every canonical book by an author (any credited name containing p_name). Used by the
-- series-books function to match volumes spelled differently across catalogues.
create or replace function public.books_by_author(p_name text, p_limit int default 200)
returns table (id uuid, title text, authors text[])
language sql stable set search_path = public as $$
  with linked as (
    select distinct coalesce(b.dup_of, b.id) as id
    from public.authors a
    join public.book_authors ba on ba.author_id = a.id
    join public.books b on b.id = ba.book_id
    where exists (select 1 from unnest(array[a.name] || a.alt_names) n where n ilike '%' || trim(p_name) || '%')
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
revoke all on function public.books_by_author(text, int) from public, anon;
grant execute on function public.books_by_author(text, int) to authenticated, service_role;

-- A series by any of its names ("Harry Potter", "the harry potter series", "hp" if stored as
-- an alt name). Verified series win over unverified (Gemini) ones, then the one with most books.
create or replace function public.series_key(p text)
returns text language sql immutable parallel safe as $$
  select trim(regexp_replace(
    regexp_replace(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', ' ', 'g'), '^(the )', ''),
    ' (series|books|novels|saga|sequence)$', ''))
$$;

create or replace function public.find_series(p_name text)
returns setof public.series
language sql stable set search_path = public as $$
  select s.*
  from public.series s
  where public.series_key(p_name) <> ''
    and (public.series_key(s.name) = public.series_key(p_name)
      or exists (select 1 from unnest(s.alt_names) n where public.series_key(n) = public.series_key(p_name)))
  order by s.verified desc,
    (select count(*) from public.book_series bs where bs.series_id = s.id and bs.is_main) desc
  limit 1;
$$;
revoke all on function public.find_series(text) from public, anon;
grant execute on function public.find_series(text) to authenticated, service_role;

-- The series a book belongs to, with its place and the next volume (for the book page).
create or replace function public.book_series_of(p_book uuid)
returns table (series_id uuid, series_name text, series_position numeric, total int, next_book_id uuid, verified boolean)
language sql stable set search_path = public as $$
  select s.id, s.name, bs.position,
    (select count(*)::int from public.book_series x where x.series_id = s.id and x.is_main),
    (select x.book_id from public.book_series x
      where x.series_id = s.id and x.is_main and x.position > bs.position
      order by x.position limit 1),
    s.verified
  from public.book_series bs
  join public.series s on s.id = bs.series_id
  join public.books b on b.id = p_book
  where bs.book_id in (b.id, b.dup_of)
  order by s.verified desc, bs.is_main desc;
$$;
revoke all on function public.book_series_of(uuid) from public, anon;
grant execute on function public.book_series_of(uuid) to authenticated, service_role;
