-- M5: friend recommendations land on the receiver's Want to read shelf.
create type public.rec_status as enum ('added', 'reading', 'read', 'dismissed');

create table public.friend_recs (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  note text check (char_length(note) <= 300),
  status public.rec_status not null default 'added',
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  constraint no_self_rec check (from_user <> to_user),
  unique (from_user, to_user, book_id)
);
create index friend_recs_to on public.friend_recs (to_user, created_at desc);
create index friend_recs_from on public.friend_recs (from_user, created_at desc);

alter table public.friend_recs enable row level security;
create policy "friend_recs: sender or receiver read" on public.friend_recs for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));
create policy "friend_recs: mutuals send" on public.friend_recs for insert to authenticated
  with check (from_user = (select auth.uid()) and public.are_mutuals(from_user, to_user));
create policy "friend_recs: receiver updates" on public.friend_recs for update to authenticated
  using (to_user = (select auth.uid())) with check (to_user = (select auth.uid()));
grant select, insert on public.friend_recs to authenticated;
grant update (seen_at, status) on public.friend_recs to authenticated;

-- Put the book on the receiver's Want to read shelf without touching an
-- existing entry, and start the rec at the receiver's current status.
create or replace function public.friend_rec_deliver()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_status public.shelf_status;
begin
  insert into public.user_books (user_id, book_id, status, source)
  values (new.to_user, new.book_id, 'want', 'friend')
  on conflict (user_id, book_id) do nothing;
  select status into v_status from public.user_books where user_id = new.to_user and book_id = new.book_id;
  if v_status in ('reading', 'read') then
    update public.friend_recs set status = v_status::text::public.rec_status where id = new.id;
  end if;
  return null;
end;
$$;
create trigger friend_recs_deliver after insert on public.friend_recs
  for each row execute function public.friend_rec_deliver();

-- Keep rec status in step with the receiver's shelf.
create or replace function public.friend_rec_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    update public.friend_recs
       set status = case new.status when 'want' then 'added' else new.status::text end::public.rec_status
     where to_user = new.user_id and book_id = new.book_id and status <> 'dismissed';
  end if;
  return null;
end;
$$;
create trigger user_books_rec_sync after update of status on public.user_books
  for each row execute function public.friend_rec_sync();
