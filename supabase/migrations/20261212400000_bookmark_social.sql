-- Bookmark nice-to-haves:
--  N1 feed_for's book JSON carries page_count, so log posts can show "p. 142 of 320, 44%".
--  N3 friend_shelf returns current_page (only for shelf rows you may already see).
--  N6 progress notifications: when someone you follow crosses half of a book or finishes it.
--     One row per reader, book and milestone (no duplicates); visible per shelf visibility.
-- Undo: supabase/rollbacks/20261212400000_bookmark_social_down.sql

create or replace function public.feed_for(
  p_before timestamptz default now(), p_limit int default 20, p_author uuid default null)
returns table (
  id uuid, kind public.post_kind, created_at timestamptz, caption text,
  author jsonb, book jsonb, log jsonb, quote jsonb,
  kudos_count int, comment_count int, i_kudoed boolean, rating numeric)
language sql stable security invoker set search_path = public as $$
  select p.id, p.kind, p.created_at, p.caption,
    (select jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name,
                               'avatar_url', a.avatar_url)
       from public.public_profiles a where a.id = p.user_id),
    (select jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url,
                               'page_count', b.page_count)
       from public.books b where b.id = p.book_id),
    (select jsonb_build_object('id', l.id, 'pages', l.pages, 'minutes', l.minutes, 'note', l.note,
                               'log_date', l.log_date, 'end_page', l.end_page)
       from public.reading_logs l where l.id = p.log_id),
    (select jsonb_build_object('text', q.text, 'image_path', q.image_path, 'page', q.page)
       from public.quotes q where q.id = p.quote_id),
    (select count(*)::int from public.kudos k where k.post_id = p.id),
    (select count(*)::int from public.comments c where c.post_id = p.id),
    exists (select 1 from public.kudos k where k.post_id = p.id and k.user_id = auth.uid()),
    p.rating
  from public.posts p
  where p.created_at < coalesce(p_before, now())
    and (
      (p_author is null and (p.user_id = auth.uid()
         or p.user_id in (select followee_id from public.follows where follower_id = auth.uid())))
      or p.user_id = p_author
    )
  order by p.created_at desc
  limit least(coalesce(p_limit, 20), 50);
$$;
revoke execute on function public.feed_for(timestamptz, int, uuid) from public, anon;
grant execute on function public.feed_for(timestamptz, int, uuid) to authenticated;

drop function if exists public.friend_shelf(uuid);
create function public.friend_shelf(p_user uuid)
returns table (
  book_id uuid, status public.shelf_status, rating numeric, favourite boolean,
  read_precision text, started_at timestamptz, finished_at timestamptz, updated_at timestamptz,
  book jsonb, current_page int
)
language sql stable security definer set search_path = public as $$
  select ub.book_id, ub.status, ub.rating, ub.favourite, ub.read_precision,
         ub.started_at, ub.finished_at, ub.updated_at,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors,
                            'cover_url', b.cover_url, 'ol_work_key', b.ol_work_key,
                            'page_count', coalesce(ub.page_count_override, b.page_count)),
         ub.current_page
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

-- N6. Reading milestones that followers hear about.
create table if not exists public.reading_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  kind text not null check (kind in ('half', 'finished')),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, kind)
);
create index if not exists reading_milestones_recent on public.reading_milestones (created_at desc);
alter table public.reading_milestones enable row level security;
drop policy if exists "reading_milestones: owner read" on public.reading_milestones;
create policy "reading_milestones: owner read" on public.reading_milestones for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.reading_milestones to authenticated;

-- Crossing half of the book: only a move of an existing bookmark (not a first bookmark set
-- deep in, like an import or a fix), on a book you're reading.
create or replace function public.user_books_half_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_total int;
begin
  if new.status <> 'reading' or new.current_page is null or old.current_page is null then
    return null;
  end if;
  select coalesce(new.page_count_override, b.page_count) into v_total
    from public.books b where b.id = new.book_id;
  if coalesce(v_total, 0) <= 0 then return null; end if;
  if new.current_page * 2 >= v_total and old.current_page * 2 < v_total then
    insert into public.reading_milestones (user_id, book_id, kind)
    values (new.user_id, new.book_id, 'half')
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.user_books_half_milestone() from public, anon, authenticated;
drop trigger if exists user_books_half_milestone on public.user_books;
create trigger user_books_half_milestone after update of current_page on public.user_books
  for each row execute function public.user_books_half_milestone();

-- Finishing: a move onto Read, dated within the last 3 days (old reads added later stay quiet).
create or replace function public.user_books_finished_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'read' and old.status is distinct from 'read'
     and (new.finished_at is null or new.finished_at > now() - interval '3 days') then
    insert into public.reading_milestones (user_id, book_id, kind)
    values (new.user_id, new.book_id, 'finished')
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.user_books_finished_milestone() from public, anon, authenticated;
drop trigger if exists user_books_finished_milestone on public.user_books;
create trigger user_books_finished_milestone after update of status on public.user_books
  for each row execute function public.user_books_finished_milestone();

-- Milestones of the readers you follow, for books you're allowed to see on their shelves.
create or replace function public.progress_notifications(p_limit int default 30)
returns table (id uuid, kind text, created_at timestamptz, author jsonb, book jsonb)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.created_at,
    jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name,
                       'avatar_url', a.avatar_url),
    jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
  from public.reading_milestones m
  join public.follows f on f.followee_id = m.user_id and f.follower_id = auth.uid()
  join public.user_books ub on ub.user_id = m.user_id and ub.book_id = m.book_id
  join public.public_profiles a on a.id = m.user_id
  join public.books b on b.id = m.book_id
  where ub.visibility in ('public', 'followers')
    and m.created_at > now() - interval '30 days'
  order by m.created_at desc
  limit least(coalesce(p_limit, 30), 100);
$$;
revoke execute on function public.progress_notifications(int) from public, anon;
grant execute on function public.progress_notifications(int) to authenticated;
