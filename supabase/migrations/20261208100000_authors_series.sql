-- Authors and series as real records (plan: "Book database plan: authors, series and hosting").
-- Additive only: nothing existing is changed or dropped. books.authors (text[]) stays the
-- source the app reads until the code is switched over; books.embedding is untouched.
-- The new tables start empty and are filled by scripts/backfill-authors.ts (authors) and a
-- later series loader (Wikidata, Hardcover, then series_cache as unverified Gemini data).

create type public.data_source as enum ('openlibrary', 'wikidata', 'hardcover', 'google', 'gemini', 'user');
create type public.author_role as enum ('author', 'co_author', 'editor', 'translator', 'illustrator');

create table public.authors (
  id uuid primary key default gen_random_uuid(),
  ol_author_key text unique,                -- '/authors/OL216755A', as Open Library writes it
  wikidata_qid text unique,                 -- 'Q313489'
  hardcover_id bigint unique,
  name text not null,                       -- as credited on covers
  sort_name text,                           -- 'Archer, Jeffrey'
  alt_names text[] not null default '{}',   -- pen names, initials, transliterations
  bio text,
  photo_url text,
  birth_year int,
  death_year int,
  popularity int not null default 0,
  works_synced_at timestamptz,              -- last full pull of their bibliography
  created_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, public.immutable_join(alt_names)), 'B')
  ) stored
);
create index authors_search on public.authors using gin (search);
create index authors_name_lower on public.authors (lower(name));

create table public.book_authors (
  book_id uuid not null references public.books (id) on delete cascade,
  author_id uuid not null references public.authors (id) on delete cascade,
  role public.author_role not null default 'author',
  ord smallint not null default 1,          -- credit order on the book
  primary key (book_id, author_id, role)
);
create index book_authors_author on public.book_authors (author_id);

create table public.series (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,                -- 'clifton-chronicles'
  alt_names text[] not null default '{}',   -- 'Shiva Trilogy' / 'Immortals of Meluha'
  primary_author_id uuid references public.authors (id) on delete set null,
  parent_series_id uuid references public.series (id) on delete set null, -- Discworld: Watch
  status text not null default 'unknown' check (status in ('ongoing', 'complete', 'unknown')),
  planned_volumes int,
  wikidata_qid text unique,
  hardcover_id bigint unique,
  source public.data_source not null,
  verified boolean not null default false,  -- false for Gemini guesses
  newer_checked_at timestamptz,
  updated_at timestamptz not null default now()
);
create index series_primary_author on public.series (primary_author_id);

create table public.book_series (
  series_id uuid not null references public.series (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  position numeric(6, 2),                   -- 2.5 for a novella between 2 and 3
  position_label text,                      -- 'Book 0', 'Prequel'
  is_main boolean not null default true,    -- false for companions and short stories
  source public.data_source not null,
  primary key (series_id, book_id)
);
create index book_series_book on public.book_series (book_id);
create index book_series_order on public.book_series (series_id, position);

-- books: new nullable columns (no rewrite of existing rows).
alter table public.books
  add column wikidata_qid text unique,
  add column hardcover_id bigint unique,
  add column language text,                 -- ISO 639 code, e.g. 'en'
  add column release_date date;             -- exact date where known, for "new releases"

-- Same rules as books: signed-in users read, only the service role writes.
alter table public.authors enable row level security;
alter table public.book_authors enable row level security;
alter table public.series enable row level security;
alter table public.book_series enable row level security;

create policy "authors: signed-in users read" on public.authors for select to authenticated using (true);
create policy "book_authors: signed-in users read" on public.book_authors for select to authenticated using (true);
create policy "series: signed-in users read" on public.series for select to authenticated using (true);
create policy "book_series: signed-in users read" on public.book_series for select to authenticated using (true);

grant select on public.authors, public.book_authors, public.series, public.book_series to authenticated;
grant all on public.authors, public.book_authors, public.series, public.book_series to service_role;
