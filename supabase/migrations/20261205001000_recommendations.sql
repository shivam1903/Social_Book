-- M6: "For you" list.
create table public.dismissed_books (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id)
);
alter table public.dismissed_books enable row level security;
create policy "dismissed_books: owner all" on public.dismissed_books for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.dismissed_books to authenticated;

create table public.recommendations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  list text not null check (list in ('up_next', 'discover')),
  rank int not null,
  score real not null,
  fit int not null check (fit between 0 and 100),
  source text not null check (source in ('friend', 'video', 'taste')),
  reason text,
  generated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);
create index recommendations_user_list on public.recommendations (user_id, list, rank);
alter table public.recommendations enable row level security;
create policy "recommendations: owner reads" on public.recommendations for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.recommendations to authenticated;

-- One row per user: when the list was last built, and when Gemini last wrote reasons.
create table public.rec_runs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  generated_at timestamptz not null default now(),
  top_hash text,
  reasons_at timestamptz,
  reasons jsonb not null default '{}'
);
alter table public.rec_runs enable row level security;
create policy "rec_runs: owner reads" on public.rec_runs for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.rec_runs to authenticated;

-- Nearest catalogue books to a taste vector, skipping shelved and dismissed books.
create or replace function public.match_books(
  p_user uuid, p_vector extensions.vector(384), p_limit int default 200)
returns table (id uuid, title text, authors text[], subjects text[], similarity real, embedding text)
language sql stable set search_path = public, extensions as $$
  select b.id, b.title, b.authors, b.subjects,
         (1 - (b.embedding <=> p_vector))::real, b.embedding::text
  from public.books b
  where b.embedding is not null
    and not exists (select 1 from public.user_books u where u.user_id = p_user and u.book_id = b.id)
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector
  limit least(p_limit, 500);
$$;
revoke execute on function public.match_books(uuid, extensions.vector, int) from public, anon, authenticated;
grant execute on function public.match_books(uuid, extensions.vector, int) to service_role;

-- Service role writes taste_vector (not browser-writable).
grant update (taste_vector) on public.profiles to service_role;
