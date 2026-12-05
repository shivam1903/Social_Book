-- Genre and mood lists in For you: built on demand by the rec-lists function and cached here.
create table public.rec_lists (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null check (length(key) between 1 and 200),
  kind text not null check (kind in ('genre', 'mood', 'ask')),
  title text not null,
  prompt text,
  items jsonb not null default '[]',
  curated boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index rec_lists_user_recent on public.rec_lists (user_id, created_at desc);
alter table public.rec_lists enable row level security;
create policy "rec_lists: owner reads" on public.rec_lists for select to authenticated
  using (user_id = (select auth.uid()));
create policy "rec_lists: owner deletes" on public.rec_lists for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.rec_lists to authenticated;
grant select, insert, update, delete on public.rec_lists to service_role;

-- Nearest books to a vector, optionally only books whose subjects match one of the patterns
-- (ILIKE patterns such as '%mystery%'). Skips shelved and dismissed books.
create or replace function public.match_books_where(
  p_user uuid, p_vector extensions.vector(384), p_patterns text[] default null, p_limit int default 150)
returns table (id uuid, title text, authors text[], subjects text[], popularity int,
               similarity real, embedding text)
language sql stable set search_path = public, extensions as $$
  select b.id, b.title, b.authors, b.subjects, b.popularity,
         (1 - (b.embedding <=> p_vector))::real, b.embedding::text
  from public.books b
  where b.embedding is not null
    and (p_patterns is null or exists (
      select 1 from unnest(b.subjects) s, unnest(p_patterns) p where s ilike p))
    and not exists (select 1 from public.user_books u where u.user_id = p_user and u.book_id = b.id)
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector
  limit least(p_limit, 400);
$$;
revoke execute on function public.match_books_where(uuid, extensions.vector, text[], int)
  from public, anon, authenticated;
grant execute on function public.match_books_where(uuid, extensions.vector, text[], int) to service_role;
