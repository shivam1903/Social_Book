-- Bookmarks: a log now records the page you read up to (end_page). The pages read that day
-- are worked out from where your bookmark was before (start_page), and user_books.current_page
-- is the book's digital bookmark.
--
-- reading_logs.pages stays the pages read that day, which streaks, the heatmap, goals, stats
-- and feed posts already read, so none of them change. Existing rows keep their pages; this
-- only fills the new columns: each book's bookmark becomes the pages logged so far (capped at
-- the book's page count when we know it).
--
-- Undo: supabase/rollbacks/20261212100000_bookmark_pages_down.sql

alter table public.reading_logs
  add column if not exists start_page int check (start_page is null or start_page between 0 and 20000),
  add column if not exists end_page int check (end_page is null or end_page between 0 and 20000);
alter table public.user_books
  add column if not exists current_page int check (current_page is null or current_page between 0 and 20000);

-- A log can be only a bookmark move (no new pages, no minutes) when an earlier day is moved
-- past it; and a first log deep into a long book can be more than 2,000 pages.
alter table public.reading_logs drop constraint if exists log_has_amount;
alter table public.reading_logs add constraint log_has_amount
  check (pages is not null or minutes is not null or end_page is not null);
alter table public.reading_logs drop constraint if exists reading_logs_pages_check;
alter table public.reading_logs add constraint reading_logs_pages_check
  check (pages is null or pages between 1 and 20000);

-- Backfill: walk each reader's logs of a book in order and add up the pages.
with ordered as (
  select l.id, b.page_count,
         sum(coalesce(l.pages, 0)) over w as upto,
         coalesce(l.pages, 0) as p
    from public.reading_logs l
    join public.books b on b.id = l.book_id
  window w as (partition by l.user_id, l.book_id order by l.log_date, l.created_at, l.id
               rows unbounded preceding)
)
update public.reading_logs l
   set start_page = least(o.upto - o.p, coalesce(nullif(o.page_count, 0), 20000), 20000),
       end_page = least(o.upto, coalesce(nullif(o.page_count, 0), 20000), 20000)
  from ordered o
 where o.id = l.id and l.end_page is null;

-- The bookmark is where the latest log left off. Skip the updated_at trigger so shelves keep
-- their order.
alter table public.user_books disable trigger user_books_dates;
update public.user_books ub
   set current_page = last.end_page
  from (
    select distinct on (l.user_id, l.book_id) l.user_id, l.book_id, l.end_page
      from public.reading_logs l
     order by l.user_id, l.book_id, l.log_date desc, l.created_at desc, l.id desc
  ) last
 where last.user_id = ub.user_id and last.book_id = ub.book_id and ub.current_page is null;
alter table public.user_books enable trigger user_books_dates;

-- The log right after a given point in a reader's logs of a book (order: day, then time saved).
create or replace function public.next_book_log(
  p_user uuid, p_book uuid, p_date date, p_created timestamptz, p_id uuid)
returns public.reading_logs language sql stable set search_path = public as $$
  select l.* from public.reading_logs l
   where l.user_id = p_user and l.book_id = p_book
     and (l.log_date, l.created_at, l.id) > (p_date, p_created, p_id)
   order by l.log_date, l.created_at, l.id
   limit 1;
$$;
create or replace function public.prev_book_log(
  p_user uuid, p_book uuid, p_date date, p_created timestamptz, p_id uuid)
returns public.reading_logs language sql stable set search_path = public as $$
  select l.* from public.reading_logs l
   where l.user_id = p_user and l.book_id = p_book
     and (l.log_date, l.created_at, l.id) < (p_date, p_created, p_id)
   order by l.log_date desc, l.created_at desc, l.id desc
   limit 1;
$$;
revoke execute on function public.next_book_log(uuid, uuid, date, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function public.prev_book_log(uuid, uuid, date, timestamptz, uuid) from public, anon, authenticated;

-- A log now starts at a new page: its pages are the gap to where it ends.
create or replace function public.restart_log(p_log uuid, p_start int)
returns void language sql set search_path = public as $$
  update public.reading_logs l
     set start_page = p_start,
         pages = nullif(greatest(coalesce(l.end_page, p_start) - p_start, 0), 0)
   where l.id = p_log;
$$;
revoke execute on function public.restart_log(uuid, int) from public, anon, authenticated;

-- Rows inserted straight into the table (sample-data scripts) with only pages get a bookmark
-- range too, continuing from the book's bookmark.
create or replace function public.reading_logs_fill_bookmark()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_start int;
begin
  if new.end_page is not null then return new; end if;
  select coalesce(ub.current_page, 0) into v_start
    from public.user_books ub where ub.user_id = new.user_id and ub.book_id = new.book_id;
  new.start_page := coalesce(new.start_page, v_start, 0);
  new.end_page := least(new.start_page + coalesce(new.pages, 0), 20000);
  update public.user_books ub set current_page = new.end_page
   where ub.user_id = new.user_id and ub.book_id = new.book_id
     and coalesce(ub.current_page, 0) <= new.end_page;
  return new;
end;
$$;
revoke execute on function public.reading_logs_fill_bookmark() from public, anon, authenticated;
drop trigger if exists reading_logs_fill_bookmark on public.reading_logs;
create trigger reading_logs_fill_bookmark before insert on public.reading_logs
  for each row execute function public.reading_logs_fill_bookmark();

-- Log a session by the page you reached (p_end_page). Older app versions still send p_pages
-- (pages read), which moves the bookmark on by that many.
--  * First log of a book: pages count from p_start_page (where you were before), else page 0.
--  * A page behind your bookmark moves the bookmark back (no log, unless minutes are given);
--    on a book you already finished it starts a fresh read from page 0.
--  * An earlier day fits between the logs around it: it can't go past a later day's page, and
--    the next log's pages shrink to what was left.
drop function if exists public.log_reading(uuid, int, int, text, date);
create function public.log_reading(
  p_book uuid, p_pages int default null, p_minutes int default null,
  p_note text default null, p_log_date date default null,
  p_end_page int default null, p_start_page int default null)
returns table (log_id uuid, current_streak int, best_streak int, pages int,
               start_page int, end_page int, page_count int, bookmark_moved boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_today date;
  v_date date;
  v_log uuid;
  v_prev public.reading_logs;
  v_next public.reading_logs;
  v_bookmark int;
  v_status public.shelf_status;
  v_total int;
  v_start int;
  v_end int;
  v_pages int;
  v_note text := nullif(trim(p_note), '');
begin
  if v_user is null then raise exception 'not signed in'; end if;
  v_today := public.local_today(v_user);
  v_date := coalesce(p_log_date, v_today);
  if v_date > v_today then raise exception 'You can''t log a day that hasn''t happened yet.'; end if;
  if v_date < v_today - 30 then raise exception 'You can log up to 30 days back.'; end if;
  if p_end_page is null and p_pages is null and p_minutes is null then
    raise exception 'Add the page you reached, or the minutes you read.';
  end if;
  if p_end_page is not null and (p_end_page < 0 or p_end_page > 20000) then
    raise exception 'That page number looks off.';
  end if;

  select b.page_count into v_total from public.books b where b.id = p_book;
  select ub.current_page, ub.status into v_bookmark, v_status
    from public.user_books ub where ub.user_id = v_user and ub.book_id = p_book;
  -- A new log goes after every log of its day that already exists.
  v_prev := public.prev_book_log(v_user, p_book, v_date + 1, '-infinity', null);
  v_next := public.next_book_log(v_user, p_book, v_date + 1, '-infinity', null);

  if v_next.id is not null then
    v_start := coalesce(v_next.start_page, v_prev.end_page, 0);
  else
    v_start := coalesce(v_bookmark, v_prev.end_page, greatest(p_start_page, 0), 0);
  end if;
  v_end := case
    when p_end_page is not null then p_end_page
    when p_pages is not null then least(v_start + p_pages, 20000)
    else v_start end;

  if v_end < v_start then
    if v_next.id is not null then
      raise exception 'By that day your bookmark was already at page %.', v_start;
    elsif v_status = 'read' then
      v_start := 0; -- reading it again
    else
      -- Behind the bookmark: you're fixing it.
      update public.user_books ub set current_page = v_end
       where ub.user_id = v_user and ub.book_id = p_book;
      if p_minutes is null then
        return query select null::uuid, s.current_streak, s.best_streak, 0, v_end, v_end, v_total, true
          from public.refresh_streak(v_user) s;
        return;
      end if;
      v_start := v_end;
    end if;
  end if;
  if v_next.id is not null and v_next.end_page is not null and v_end > v_next.end_page then
    raise exception 'You logged page % on a later day, so this day can''t go past it.', v_next.end_page;
  end if;
  v_pages := nullif(v_end - v_start, 0);
  if v_pages is null and p_minutes is null then
    raise exception 'Your bookmark is already at page %. Add the page you reached, or minutes.', v_end;
  end if;

  insert into public.reading_logs (user_id, book_id, log_date, pages, minutes, note, start_page, end_page)
  values (v_user, p_book, v_date, v_pages, p_minutes, v_note, v_start, v_end)
  returning id into v_log;

  insert into public.posts (user_id, kind, book_id, log_id, caption)
  values (v_user, 'log', p_book, v_log, v_note);

  insert into public.user_books (user_id, book_id, status, source)
  values (v_user, p_book, 'reading', 'self')
  on conflict (user_id, book_id) do update set status = 'reading'
    where public.user_books.status = 'want';

  if v_next.id is not null then
    perform public.restart_log(v_next.id, v_end);
  else
    update public.user_books ub set current_page = v_end
     where ub.user_id = v_user and ub.book_id = p_book;
  end if;

  return query select v_log, s.current_streak, s.best_streak, coalesce(v_pages, 0), v_start, v_end,
                      v_total, false
    from public.refresh_streak(v_user) s;
end;
$$;
revoke execute on function public.log_reading(uuid, int, int, text, date, int, int) from public, anon;
grant execute on function public.log_reading(uuid, int, int, text, date, int, int) to authenticated;

-- Edit a log: its day, the page it reached, minutes, note. The log first leaves its old place
-- (the next log then starts where this one started), then fits in at its new place.
drop function if exists public.edit_log(uuid, int, int, text, date);
create function public.edit_log(
  p_log uuid, p_pages int default null, p_minutes int default null,
  p_note text default null, p_log_date date default null, p_end_page int default null)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_old public.reading_logs;
  v_today date;
  v_date date;
  v_old_next public.reading_logs;
  v_prev public.reading_logs;
  v_next public.reading_logs;
  v_bookmark int;
  v_start int;
  v_end int;
  v_pages int;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select * into v_old from public.reading_logs l where l.id = p_log and l.user_id = v_user;
  if v_old.id is null then raise exception 'That log isn''t yours or no longer exists.'; end if;
  if p_end_page is null and p_pages is null and p_minutes is null then
    raise exception 'Add the page you reached, or minutes.';
  end if;
  if p_end_page is not null and (p_end_page < 0 or p_end_page > 20000) then
    raise exception 'That page number looks off.';
  end if;
  v_today := public.local_today(v_user);
  v_date := coalesce(p_log_date, v_old.log_date);
  if v_date <> v_old.log_date then
    if v_date > v_today then raise exception 'You can''t log a day that hasn''t happened yet.'; end if;
    if v_date < least(v_old.log_date, v_today - 30) then raise exception 'You can move a log up to 30 days back.'; end if;
  end if;
  select ub.current_page into v_bookmark
    from public.user_books ub where ub.user_id = v_user and ub.book_id = v_old.book_id;

  -- Leave the old place.
  v_old_next := public.next_book_log(v_user, v_old.book_id, v_old.log_date, v_old.created_at, v_old.id);
  if v_old_next.id is not null then
    perform public.restart_log(v_old_next.id, coalesce(v_old.start_page, 0));
  end if;

  -- Neighbours at the new place (fresh reads, so they see the restart above).
  v_prev := public.prev_book_log(v_user, v_old.book_id, v_date, v_old.created_at, v_old.id);
  v_next := public.next_book_log(v_user, v_old.book_id, v_date, v_old.created_at, v_old.id);
  if v_next.id is not null then
    v_start := coalesce(v_next.start_page, v_prev.end_page, 0);
  elsif v_old_next.id is null then
    v_start := coalesce(v_old.start_page, v_prev.end_page, 0); -- was the latest, still is
  else
    v_start := coalesce(v_bookmark, v_prev.end_page, 0); -- moved to be the latest
  end if;
  v_end := case
    when p_end_page is not null then p_end_page
    when p_pages is not null then least(v_start + p_pages, 20000)
    else v_start end;

  if v_end < v_start then
    raise exception 'Before this day your bookmark was at page %, so pick that page or later.', v_start;
  end if;
  if v_next.id is not null and v_next.end_page is not null and v_end > v_next.end_page then
    raise exception 'You logged page % on a later day, so this day can''t go past it.', v_next.end_page;
  end if;
  v_pages := nullif(v_end - v_start, 0);
  if v_pages is null and p_minutes is null then
    raise exception 'That doesn''t move your bookmark past page %. Add a later page, or minutes.', v_start;
  end if;

  update public.reading_logs l
     set pages = v_pages, minutes = p_minutes, note = nullif(trim(p_note), ''),
         log_date = v_date, start_page = v_start, end_page = v_end
   where l.id = p_log;
  update public.posts p set caption = nullif(trim(p_note), '') where p.log_id = p_log and p.kind = 'log';

  if v_next.id is not null then
    perform public.restart_log(v_next.id, v_end);
  end if;
  -- The bookmark follows the latest log (unless you moved it yourself since).
  if v_next.id is null then
    update public.user_books ub set current_page = v_end
     where ub.user_id = v_user and ub.book_id = v_old.book_id;
  elsif v_old_next.id is null and v_bookmark is not distinct from v_old.end_page then
    update public.user_books ub
       set current_page = (select l.end_page from public.reading_logs l
                            where l.user_id = v_user and l.book_id = v_old.book_id
                            order by l.log_date desc, l.created_at desc, l.id desc limit 1)
     where ub.user_id = v_user and ub.book_id = v_old.book_id;
  end if;

  return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
revoke execute on function public.edit_log(uuid, int, int, text, date, int) from public, anon;
grant execute on function public.edit_log(uuid, int, int, text, date, int) to authenticated;

-- Delete a log: the next log starts where it started, and if it was the latest, the bookmark
-- goes back to where it was before that day.
create or replace function public.delete_log(p_log uuid)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_old public.reading_logs;
  v_next public.reading_logs;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select * into v_old from public.reading_logs l where l.id = p_log and l.user_id = v_user;
  if v_old.id is null then raise exception 'That log isn''t yours or no longer exists.'; end if;
  v_next := public.next_book_log(v_user, v_old.book_id, v_old.log_date, v_old.created_at, v_old.id);
  delete from public.reading_logs l where l.id = p_log;
  if v_next.id is not null then
    perform public.restart_log(v_next.id, coalesce(v_old.start_page, 0));
  else
    update public.user_books ub set current_page = nullif(coalesce(v_old.start_page, 0), 0)
     where ub.user_id = v_user and ub.book_id = v_old.book_id
       and ub.current_page is not distinct from v_old.end_page;
  end if;
  return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
grant execute on function public.delete_log(uuid) to authenticated;

-- The feed's log now says which page it reached.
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
