-- Step 2 of 3: rewrite the column as halfvec(384). Its text form is the same '[0.1,...]', so
-- Edge Functions that write or read vectors as text need no change. Functions that compare
-- with a query vector cast it to halfvec so the new index is used. taste_vector stays vector.
alter table public.books
  alter column embedding type extensions.halfvec(384) using embedding::extensions.halfvec(384);

create or replace function public.match_books(p_user uuid, p_vector extensions.vector, p_limit integer default 200)
returns table (id uuid, title text, authors text[], subjects text[], similarity real, embedding text)
language sql stable set search_path to 'public', 'extensions' as $$
  select b.id, b.title, b.authors, b.subjects,
         (1 - (b.embedding <=> p_vector::extensions.halfvec(384)))::real, b.embedding::text
  from public.books b
  where b.embedding is not null and b.dup_of is null and not b.junk
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = b.id or s.dup_of = b.id))
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector::extensions.halfvec(384)
  limit least(p_limit, 500);
$$;

create or replace function public.match_books_where(p_user uuid, p_vector extensions.vector, p_patterns text[] default null, p_limit integer default 150)
returns table (id uuid, title text, authors text[], subjects text[], popularity integer, similarity real, embedding text)
language sql stable set search_path to 'public', 'extensions' as $$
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
$$;

create or replace function public.set_book_embeddings(p_rows jsonb)
returns integer language sql security definer set search_path to 'public', 'extensions' as $$
  with r as (
    select (e->>'id')::uuid id, (e->>'embedding')::extensions.halfvec(384) v
    from jsonb_array_elements(p_rows) e
  ), u as (
    update public.books b set embedding = r.v from r where b.id = r.id returning 1
  )
  select count(*)::int from u;
$$;
