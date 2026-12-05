-- M2: shared book catalogue (cached from Open Library) and user shelves.
create table public.books (
  id uuid primary key default gen_random_uuid(),
  ol_work_key text unique not null,          -- e.g. /works/OL27448W
  google_volume_id text,
  isbn13 text,
  title text not null,
  authors text[] not null default '{}',
  description text,
  subjects text[] not null default '{}',
  cover_url text,
  page_count int,
  first_published int,
  popularity int not null default 0,         -- Open Library edition/readers count, for seed ordering
  embedding extensions.vector(384),
  details_fetched_at timestamptz,
  created_at timestamptz not null default now()
);

create index books_embedding_hnsw on public.books
  using hnsw (embedding extensions.vector_cosine_ops);
create index books_missing_embedding on public.books (created_at) where embedding is null;
create index books_title_trgm_fallback on public.books (lower(title));

alter table public.books enable row level security;
create policy "books: signed-in users read" on public.books for select to authenticated using (true);
-- No insert/update policies: only Edge Functions (service role) write books.
grant select on public.books to authenticated;

create type public.shelf_status as enum ('want', 'reading', 'read');
create type public.book_source as enum ('self', 'onboarding', 'friend', 'video', 'for_you');

create table public.user_books (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  status public.shelf_status not null default 'want',
  rating smallint check (rating between 1 and 5),
  source public.book_source not null default 'self',
  favourite boolean not null default false,
  added_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);
create index user_books_user_status on public.user_books (user_id, status);

alter table public.user_books enable row level security;
create policy "user_books: owner all" on public.user_books for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.user_books to authenticated;

-- Keep started/finished dates in step with status changes.
create or replace function public.user_books_dates()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.status = 'reading' and new.started_at is null then new.started_at = now(); end if;
  if new.status = 'read' and new.finished_at is null then new.finished_at = now(); end if;
  if new.status <> 'read' then new.finished_at = null; end if;
  return new;
end;
$$;
create trigger user_books_dates before insert or update on public.user_books
  for each row execute function public.user_books_dates();
