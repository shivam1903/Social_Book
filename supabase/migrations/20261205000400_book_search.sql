-- Fast local search over the cached catalogue, so search does not wait on
-- Open Library (which often takes 4-12 s).
create or replace function public.immutable_join(arr text[])
returns text language sql immutable parallel safe as $$ select array_to_string(arr, ' ') $$;

alter table public.books add column search tsvector
  generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, public.immutable_join(authors)), 'B')
  ) stored;
create index books_search_idx on public.books using gin (search);

create or replace function public.search_books(p_query text, p_limit int default 12)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  select b.*
  from public.books b,
       websearch_to_tsquery('simple', p_query) q
  where b.search @@ q or b.title ilike '%' || p_query || '%'
  order by ts_rank(b.search, q) desc, b.popularity desc
  limit least(p_limit, 30);
$$;
grant execute on function public.search_books(text, int) to authenticated;
