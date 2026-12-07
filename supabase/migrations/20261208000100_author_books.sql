-- "Jeffrey Archer" in the search box: every book by that author, not just the top 12 matches.
-- Each word of the query must appear in one credited author name (any order, any case). The
-- full-text index narrows the candidates first, so this stays fast on the whole catalogue.
create or replace function public.author_books(p_query text, p_limit int default 100)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  with words as (
    select array_agg(w) as ws
    from regexp_split_to_table(lower(trim(p_query)), '[^[:alnum:]]+') w
    where length(w) >= 2
  )
  select b.*
  from public.books b, words
  where length(trim(p_query)) >= 4
    and cardinality(words.ws) >= 1
    and b.search @@ plainto_tsquery('simple', p_query)
    and b.dup_of is null and not b.junk
    and exists (
      select 1 from unnest(b.authors) a
      where (select bool_and(lower(a) like '%' || w || '%') from unnest(words.ws) w)
    )
  order by b.popularity desc
  limit least(coalesce(p_limit, 100), 200);
$$;
revoke all on function public.author_books(text, int) from public, anon;
grant execute on function public.author_books(text, int) to authenticated;
