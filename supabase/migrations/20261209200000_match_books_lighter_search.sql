-- ef_search 500 made each HNSW search do far more distance work than needed: on the free tier's
-- small shared CPU, once background loads had used up its burst, match_books for one user took
-- 4 to 8 s (For you timed out). 300 gives the same top 10 as an exact search for every user's
-- taste vector (500 did too; 200 and 250 missed one), at a fraction of the cost. Iterative scans
-- still fetch more when shelf or subject filters drop rows.
create or replace function public.match_books(p_user uuid, p_vector extensions.vector, p_limit integer default 200)
returns table (id uuid, title text, authors text[], subjects text[], similarity real, embedding text)
language plpgsql stable set search_path to 'public', 'extensions' as $$
begin
  perform set_config('hnsw.ef_search', '300', true);
  perform set_config('hnsw.iterative_scan', 'strict_order', true);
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

create or replace function public.match_books_where(p_user uuid, p_vector extensions.vector, p_patterns text[] default null, p_limit integer default 150)
returns table (id uuid, title text, authors text[], subjects text[], popularity integer, similarity real, embedding text)
language plpgsql stable set search_path to 'public', 'extensions' as $$
begin
  perform set_config('hnsw.ef_search', '300', true);
  perform set_config('hnsw.iterative_scan', 'strict_order', true);
  return query
  select b.id, b.title, b.authors, b.subjects, b.popularity,
         (1 - (b.embedding <=> p_vector::extensions.halfvec(384)))::real, b.embedding::text
  from public.books b
  where b.embedding is not null and b.dup_of is null and not b.junk
    and (p_patterns is null or exists (
      select 1 from unnest(b.subjects) s, unnest(p_patterns) p where s ilike p))
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = b.id or s.dup_of = b.id))
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector::extensions.halfvec(384)
  limit least(p_limit, 400);
end;
$$;
