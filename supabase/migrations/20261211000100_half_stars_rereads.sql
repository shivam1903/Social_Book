-- Half-star ratings (0.5 to 5 in half steps) and rereads: each time you finish a book is a
-- read-through with its own dates.

-- 1. Half stars. friend_shelf returns the rating, so it is rebuilt with the new type.
drop function if exists public.friend_shelf(uuid);
alter table public.user_books drop constraint if exists user_books_rating_check;
alter table public.user_books alter column rating type numeric(2, 1) using rating::numeric(2, 1);
alter table public.user_books add constraint user_books_rating_check
  check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2));

create function public.friend_shelf(p_user uuid)
returns table (
  book_id uuid, status public.shelf_status, rating numeric, favourite boolean,
  read_precision text, started_at timestamptz, finished_at timestamptz, updated_at timestamptz,
  book jsonb
)
language sql stable security definer set search_path = public as $$
  select ub.book_id, ub.status, ub.rating, ub.favourite, ub.read_precision,
         ub.started_at, ub.finished_at, ub.updated_at,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors,
                            'cover_url', b.cover_url, 'ol_work_key', b.ol_work_key)
  from public.user_books ub
  join public.books b on b.id = ub.book_id
  where ub.user_id = p_user
    and (p_user = auth.uid()
         or ub.visibility = 'public'
         or (ub.visibility = 'followers' and public.can_see(p_user)))
  order by ub.updated_at desc
  limit 1000;
$$;
revoke execute on function public.friend_shelf(uuid) from public, anon;
grant execute on function public.friend_shelf(uuid) to authenticated;

-- 2. Read-throughs. Private to you, like your notes.
create table public.read_throughs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  started_on date,
  finished_on date,
  created_at timestamptz not null default now(),
  check (started_on is null or finished_on is null or started_on <= finished_on)
);
create index read_throughs_user_book on public.read_throughs (user_id, book_id);

alter table public.read_throughs enable row level security;
create policy "read_throughs: owner all" on public.read_throughs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.read_throughs to authenticated;

-- Each move onto the Read shelf records a read-through.
create or replace function public.user_books_read_through()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read') then
    insert into public.read_throughs (user_id, book_id, started_on, finished_on)
    values (new.user_id, new.book_id,
            least(new.started_at, coalesce(new.finished_at, now()))::date,
            coalesce(new.finished_at, now())::date);
  end if;
  return null;
end;
$$;
revoke execute on function public.user_books_read_through() from public, anon, authenticated;
create trigger user_books_read_through after insert or update of status on public.user_books
  for each row execute function public.user_books_read_through();

-- Books already on the Read shelf start with one read-through.
insert into public.read_throughs (user_id, book_id, started_on, finished_on)
select user_id, book_id, least(started_at, finished_at)::date, finished_at::date
from public.user_books
where status = 'read';
