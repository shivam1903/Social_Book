-- M7: imports from YouTube Shorts, screenshots and pasted captions.
create type public.import_kind as enum ('youtube', 'screenshot', 'caption');

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.import_kind not null,
  url text,
  raw_text text,
  status text not null default 'processing' check (status in ('processing', 'done', 'failed')),
  error text,
  created_at timestamptz not null default now()
);
create index imports_user_created on public.imports (user_id, created_at desc);
alter table public.imports enable row level security;
create policy "imports: owner reads" on public.imports for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.imports to authenticated;

create table public.import_items (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.imports (id) on delete cascade,
  title_guess text not null,
  author_guess text,
  confidence real,
  book_id uuid references public.books (id) on delete set null,
  fit_score int check (fit_score between 0 and 100),
  added boolean not null default false
);
create index import_items_import on public.import_items (import_id);
create index import_items_book on public.import_items (book_id);
alter table public.import_items enable row level security;
create policy "import_items: owner reads" on public.import_items for select to authenticated
  using (exists (select 1 from public.imports i where i.id = import_id and i.user_id = (select auth.uid())));
create policy "import_items: owner marks added" on public.import_items for update to authenticated
  using (exists (select 1 from public.imports i where i.id = import_id and i.user_id = (select auth.uid())));
grant select on public.import_items to authenticated;
grant update (added) on public.import_items to authenticated;
