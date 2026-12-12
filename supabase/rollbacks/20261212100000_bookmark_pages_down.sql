-- Undo 20261212100000_bookmark_pages.sql. Not a migration: run by hand only if the bookmark
-- change has to come out:  npx supabase db query --remote -f supabase/rollbacks/20261212100000_bookmark_pages_down.sql
-- then add a new migration that records the same, so migrations and the database agree.
-- Daily pages were never rewritten by the forward migration, so dropping the new columns loses
-- only the bookmarks. Logs saved after it shipped keep the pages it worked out for them.
begin;

drop trigger if exists reading_logs_fill_bookmark on public.reading_logs;
drop function if exists public.reading_logs_fill_bookmark();
drop function if exists public.log_reading(uuid, int, int, text, date, int, int);
drop function if exists public.edit_log(uuid, int, int, text, date, int);

-- log_reading as in 20261205001500_log_past_days.sql
create or replace function public.log_reading(
  p_book uuid, p_pages int default null, p_minutes int default null,
  p_note text default null, p_log_date date default null)
returns table (log_id uuid, current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_date date;
  v_log uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  v_today := public.local_today(v_user);
  v_date := coalesce(p_log_date, v_today);
  if v_date > v_today then raise exception 'You can''t log a day that hasn''t happened yet.'; end if;
  if v_date < v_today - 30 then raise exception 'You can log up to 30 days back.'; end if;

  insert into public.reading_logs (user_id, book_id, log_date, pages, minutes, note)
  values (v_user, p_book, v_date, p_pages, p_minutes, nullif(trim(p_note), ''))
  returning id into v_log;

  insert into public.posts (user_id, kind, book_id, log_id, caption)
  values (v_user, 'log', p_book, v_log, nullif(trim(p_note), ''));

  insert into public.user_books (user_id, book_id, status, source)
  values (v_user, p_book, 'reading', 'self')
  on conflict (user_id, book_id) do update set status = 'reading'
    where public.user_books.status = 'want';

  return query select v_log, s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
grant execute on function public.log_reading(uuid, int, int, text, date) to authenticated;

-- edit_log and delete_log as in 20261206000300_edit_logs.sql
create or replace function public.edit_log(
  p_log uuid, p_pages int default null, p_minutes int default null,
  p_note text default null, p_log_date date default null)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_old date;
  v_today date;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select l.log_date into v_old from public.reading_logs l where l.id = p_log and l.user_id = v_user;
  if v_old is null then raise exception 'That log isn''t yours or no longer exists.'; end if;
  if p_pages is null and p_minutes is null then raise exception 'Add pages or minutes.'; end if;
  v_today := public.local_today(v_user);
  if p_log_date is not null and p_log_date <> v_old then
    if p_log_date > v_today then raise exception 'You can''t log a day that hasn''t happened yet.'; end if;
    if p_log_date < least(v_old, v_today - 30) then raise exception 'You can move a log up to 30 days back.'; end if;
  end if;

  update public.reading_logs l
     set pages = p_pages, minutes = p_minutes, note = nullif(trim(p_note), ''),
         log_date = coalesce(p_log_date, l.log_date)
   where l.id = p_log;
  update public.posts p set caption = nullif(trim(p_note), '') where p.log_id = p_log and p.kind = 'log';

  return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
grant execute on function public.edit_log(uuid, int, int, text, date) to authenticated;

create or replace function public.delete_log(p_log uuid)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in'; end if;
  delete from public.reading_logs l where l.id = p_log and l.user_id = v_user;
  if not found then raise exception 'That log isn''t yours or no longer exists.'; end if;
  return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
grant execute on function public.delete_log(uuid) to authenticated;

-- feed_for as in 20261211000500_reviews.sql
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
    (select jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
       from public.books b where b.id = p.book_id),
    (select jsonb_build_object('id', l.id, 'pages', l.pages, 'minutes', l.minutes, 'note', l.note, 'log_date', l.log_date)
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

drop function if exists public.restart_log(uuid, int);
drop function if exists public.next_book_log(uuid, uuid, date, timestamptz, uuid);
drop function if exists public.prev_book_log(uuid, uuid, date, timestamptz, uuid);

-- NOT VALID: rows saved since (bookmark-only logs, big first days) stay as they are.
alter table public.reading_logs drop constraint if exists log_has_amount;
alter table public.reading_logs add constraint log_has_amount
  check (pages is not null or minutes is not null) not valid;
alter table public.reading_logs drop constraint if exists reading_logs_pages_check;
alter table public.reading_logs add constraint reading_logs_pages_check
  check (pages is null or pages between 1 and 2000) not valid;

alter table public.reading_logs drop column if exists start_page, drop column if exists end_page;
alter table public.user_books drop column if exists current_page;

commit;
