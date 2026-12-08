-- Your own lists ("Books that made me cry", "Summer 2026"), each with books in your order.
create table public.book_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 500),
  visibility text not null default 'public' check (visibility in ('public', 'followers', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index book_lists_user on public.book_lists (user_id, updated_at desc);

create table public.book_list_items (
  list_id uuid not null references public.book_lists (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (list_id, book_id)
);
create index book_list_items_book on public.book_list_items (book_id);

alter table public.book_lists enable row level security;
alter table public.book_list_items enable row level security;

create policy "book_lists: owner all" on public.book_lists for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "book_lists: others read shared" on public.book_lists for select to authenticated
  using (visibility = 'public' or (visibility = 'followers' and public.can_see(user_id)));

-- Items follow their list: anyone who can see the list sees its books; only the owner edits.
create policy "book_list_items: read with list" on public.book_list_items for select to authenticated
  using (exists (select 1 from public.book_lists l where l.id = list_id));
create policy "book_list_items: owner writes" on public.book_list_items for all to authenticated
  using (exists (select 1 from public.book_lists l where l.id = list_id and l.user_id = (select auth.uid())))
  with check (exists (select 1 from public.book_lists l where l.id = list_id and l.user_id = (select auth.uid())));

grant select, insert, update, delete on public.book_lists, public.book_list_items to authenticated;

-- Adding or removing a book bumps the list to the top of your lists.
create or replace function public.book_list_touch()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.book_lists set updated_at = now() where id = coalesce(new.list_id, old.list_id);
  return null;
end;
$$;
revoke execute on function public.book_list_touch() from public, anon, authenticated;
create trigger book_list_items_touch after insert or delete on public.book_list_items
  for each row execute function public.book_list_touch();
