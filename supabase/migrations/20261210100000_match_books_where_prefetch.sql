-- For you lists timed out. match_books_where pushed the subject filter (an ILIKE over every
-- subject) into an HNSW iterative scan in strict order: for a filter like Mystery the scan walked
-- thousands of index entries, fetching each book row to test it, and such a scan does not stop
-- promptly when the statement times out, so slow calls piled up and starved the small database.
-- Now: one bounded HNSW search (the 400 nearest books, no iterative scan), then the subject,
-- shelf and dismissed filters on that small set. The list's query vector already leans to its
-- genre, so its nearest books are mostly in it; rec-lists tops up thin lists itself.
-- match_books gets a hard cap on iterative scans as a safety net.
create or replace function public.match_books_where(p_user uuid, p_vector extensions.vector, p_patterns text[] default null, p_limit integer default 150)
returns table (id uuid, title text, authors text[], subjects text[], popularity integer, similarity real, embedding text)
language plpgsql stable set search_path to 'public', 'extensions' as $$
begin
  perform set_config('hnsw.ef_search', '400', true);
  perform set_config('hnsw.iterative_scan', 'off', true);
  return query
  with near as materialized (
    select b.id, b.title, b.authors, b.subjects, b.popularity, b.embedding,
           b.embedding <=> p_vector::extensions.halfvec(384) as d
    from public.books b
    where b.embedding is not null and b.dup_of is null and not b.junk
    order by b.embedding <=> p_vector::extensions.halfvec(384)
    limit 400
  )
  select n.id, n.title, n.authors, n.subjects, n.popularity, (1 - n.d)::real, n.embedding::text
  from near n
  where (p_patterns is null or exists (
           select 1 from unnest(n.subjects) s, unnest(p_patterns) p where s ilike p))
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = n.id or s.dup_of = n.id))
    and not exists (select 1 from public.dismissed_books x where x.user_id = p_user and x.book_id = n.id)
  order by n.d
  limit least(p_limit, 400);
end;
$$;

create or replace function public.match_books(p_user uuid, p_vector extensions.vector, p_limit integer default 200)
returns table (id uuid, title text, authors text[], subjects text[], similarity real, embedding text)
language plpgsql stable set search_path to 'public', 'extensions' as $$
begin
  perform set_config('hnsw.ef_search', '300', true);
  perform set_config('hnsw.iterative_scan', 'strict_order', true);
  perform set_config('hnsw.max_scan_tuples', '3000', true);
  return query
  select b.id, b.title, b.authors, b.subjects,
         (1 - (b.embedding <=> p_vector::extensions.halfvec(384)))::real, b.embedding::text
  from public.books b
  where b.embedding is not null and b.dup_of is null and not b.junk
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = b.id or s.dup_of = b.id))
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector::extensions.halfvec(384)
  limit least(p_limit, 500);
end;
$$;
