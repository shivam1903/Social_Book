-- Bookmark bug fixes (follow-up to 20261212100000_bookmark_pages):
--  B1 "Read it again" left the bookmark on the last page, so the first log of a reread saved
--     nothing. Moving a book from Read back to Reading now clears its bookmark, and a log with
--     no bookmark counts from page 0 (or the start page given), not from an older read's logs.
--  B2 A log in minutes only on a book with no bookmark set the bookmark to page 0, which hid
--     the "already read up to page" field. Minutes-only logs now stay out of the page chain
--     (start_page and end_page null) and never touch the bookmark; a bookmark of 0 counts as none.
--  B3 set_bookmark(book, page): move your bookmark to any page without logging pages.
--
-- Undo: supabase/rollbacks/20261212200000_bookmark_bugs_down.sql

-- Neighbouring logs now mean neighbouring logs with a page.
create or replace function public.next_book_log(
  p_user uuid, p_book uuid, p_date date, p_created timestamptz, p_id uuid)
returns public.reading_logs language sql stable set search_path = public as $$
  select l.* from public.reading_logs l
   where l.user_id = p_user and l.book_id = p_book and l.end_page is not null
     and (l.log_date, l.created_at, l.id) > (p_date, p_created, p_id)
   order by l.log_date, l.created_at, l.id
   limit 1;
$$;
create or replace function public.prev_book_log(
  p_user uuid, p_book uuid, p_date date, p_created timestamptz, p_id uuid)
returns public.reading_logs language sql stable set search_path = public as $$
  select l.* from public.reading_logs l
   where l.user_id = p_user and l.book_id = p_book and l.end_page is not null
     and (l.log_date, l.created_at, l.id) < (p_date, p_created, p_id)
   order by l.log_date desc, l.created_at desc, l.id desc
   limit 1;
$$;
revoke execute on function public.next_book_log(uuid, uuid, date, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function public.prev_book_log(uuid, uuid, date, timestamptz, uuid) from public, anon, authenticated;

-- Direct inserts with pages get a bookmark range; minutes-only rows are left alone (B2).
create or replace function public.reading_logs_fill_bookmark()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_start int;
begin
  if new.end_page is not null or new.pages is null then return new; end if;
  select nullif(ub.current_page, 0) into v_start
    from public.user_books ub where ub.user_id = new.user_id and ub.book_id = new.book_id;
  new.start_page := coalesce(new.start_page, v_start, 0);
  new.end_page := least(new.start_page + new.pages, 20000);
  update public.user_books ub set current_page = new.end_page
   where ub.user_id = new.user_id and ub.book_id = new.book_id
     and coalesce(ub.current_page, 0) <= new.end_page;
  return new;
end;
$$;
revoke execute on function public.reading_logs_fill_bookmark() from public, anon, authenticated;

-- B1: reading a finished book again starts a fresh bookmark.
create or replace function public.user_books_reread_bookmark()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'read' and new.status = 'reading' then
    new.current_page := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.user_books_reread_bookmark() from public, anon, authenticated;
drop trigger if exists user_books_reread_bookmark on public.user_books;
create trigger user_books_reread_bookmark before update of status on public.user_books
  for each row execute function public.user_books_reread_bookmark();

create or replace function public.log_reading(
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
  select nullif(ub.current_page, 0), ub.status into v_bookmark, v_status
    from public.user_books ub where ub.user_id = v_user and ub.book_id = p_book;

  -- Minutes only: no page, so the bookmark stays where it is (B2).
  if p_end_page is null and p_pages is null then
    insert into public.reading_logs (user_id, book_id, log_date, pages, minutes, note, start_page, end_page)
    values (v_user, p_book, v_date, null, p_minutes, v_note, null, null)
    returning id into v_log;
    insert into public.posts (user_id, kind, book_id, log_id, caption)
    values (v_user, 'log', p_book, v_log, v_note);
    insert into public.user_books (user_id, book_id, status, source)
    values (v_user, p_book, 'reading', 'self')
    on conflict (user_id, book_id) do update set status = 'reading'
      where public.user_books.status = 'want';
    return query select v_log, s.current_streak, s.best_streak, 0, null::int, null::int, v_total, false
      from public.refresh_streak(v_user) s;
    return;
  end if;

  -- A new log goes after every log of its day that already exists.
  v_prev := public.prev_book_log(v_user, p_book, v_date + 1, '-infinity', null);
  v_next := public.next_book_log(v_user, p_book, v_date + 1, '-infinity', null);

  if v_next.id is not null then
    v_start := coalesce(v_next.start_page, v_prev.end_page, 0);
  else
    -- No bookmark: a first read or a reread (B1) starts at the page given, else page 0.
    v_start := coalesce(v_bookmark, greatest(p_start_page, 0), 0);
  end if;
  v_end := case
    when p_end_page is not null then p_end_page
    else least(v_start + p_pages, 20000) end;

  if v_end < v_start then
    if v_next.id is not null then
      raise exception 'By that day your bookmark was already at page %.', v_start;
    elsif v_status = 'read' then
      v_start := 0; -- reading it again
    else
      -- Behind the bookmark: you're fixing it.
      update public.user_books ub set current_page = nullif(v_end, 0)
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
    update public.user_books ub set current_page = nullif(v_end, 0)
     where ub.user_id = v_user and ub.book_id = p_book;
  end if;

  return query select v_log, s.current_streak, s.best_streak, coalesce(v_pages, 0), v_start, v_end,
                      v_total, false
    from public.refresh_streak(v_user) s;
end;
$$;
revoke execute on function public.log_reading(uuid, int, int, text, date, int, int) from public, anon;
grant execute on function public.log_reading(uuid, int, int, text, date, int, int) to authenticated;

create or replace function public.edit_log(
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

  -- A minutes-only log that stays minutes-only is outside the page chain (B2).
  if v_old.end_page is null and p_end_page is null and p_pages is null then
    update public.reading_logs l
       set minutes = p_minutes, note = nullif(trim(p_note), ''), log_date = v_date
     where l.id = p_log;
    update public.posts p set caption = nullif(trim(p_note), '') where p.log_id = p_log and p.kind = 'log';
    return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
    return;
  end if;

  select nullif(ub.current_page, 0) into v_bookmark
    from public.user_books ub where ub.user_id = v_user and ub.book_id = v_old.book_id;

  -- Leave the old place (only page logs hold one).
  v_old_next := public.next_book_log(v_user, v_old.book_id, v_old.log_date, v_old.created_at, v_old.id);
  if v_old_next.id is not null and v_old.end_page is not null then
    perform public.restart_log(v_old_next.id, coalesce(v_old.start_page, 0));
  end if;

  -- Neighbours at the new place, leaving this log itself out.
  select * into v_prev from public.reading_logs l
   where l.user_id = v_user and l.book_id = v_old.book_id and l.id <> p_log and l.end_page is not null
     and (l.log_date, l.created_at, l.id) < (v_date, v_old.created_at, v_old.id)
   order by l.log_date desc, l.created_at desc, l.id desc limit 1;
  select * into v_next from public.reading_logs l
   where l.user_id = v_user and l.book_id = v_old.book_id and l.id <> p_log and l.end_page is not null
     and (l.log_date, l.created_at, l.id) > (v_date, v_old.created_at, v_old.id)
   order by l.log_date, l.created_at, l.id limit 1;
  if v_next.id is not null then
    v_start := coalesce(v_next.start_page, v_prev.end_page, 0);
  elsif v_old.end_page is null then
    v_start := coalesce(v_bookmark, 0); -- a minutes log gets its first page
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
    update public.user_books ub set current_page = nullif(v_end, 0)
     where ub.user_id = v_user and ub.book_id = v_old.book_id;
  elsif v_old_next.id is null and v_bookmark is not distinct from v_old.end_page then
    update public.user_books ub
       set current_page = (select nullif(l.end_page, 0) from public.reading_logs l
                            where l.user_id = v_user and l.book_id = v_old.book_id
                              and l.end_page is not null
                            order by l.log_date desc, l.created_at desc, l.id desc limit 1)
     where ub.user_id = v_user and ub.book_id = v_old.book_id;
  end if;

  return query select s.current_streak, s.best_streak from public.refresh_streak(v_user) s;
end;
$$;
revoke execute on function public.edit_log(uuid, int, int, text, date, int) from public, anon;
grant execute on function public.edit_log(uuid, int, int, text, date, int) to authenticated;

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
  if v_old.end_page is null then
    null; -- minutes only: no bookmark to move
  elsif v_next.id is not null then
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

-- B3: move your bookmark to any page (0 clears it) without logging pages, posts or streak days.
create or replace function public.set_bookmark(p_book uuid, p_page int)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if p_page is null or p_page < 0 or p_page > 20000 then
    raise exception 'That page number looks off.';
  end if;
  update public.user_books ub set current_page = nullif(p_page, 0)
   where ub.user_id = v_user and ub.book_id = p_book;
  if not found then raise exception 'Put this book on a shelf first.'; end if;
  return nullif(p_page, 0);
end;
$$;
revoke execute on function public.set_bookmark(uuid, int) from public, anon;
grant execute on function public.set_bookmark(uuid, int) to authenticated;

-- Repairs. Shelf order is kept (no updated_at bump).
alter table public.user_books disable trigger user_books_dates;
update public.user_books set current_page = null where current_page = 0;
alter table public.user_books enable trigger user_books_dates;

-- Minutes-only logs that were given a zero-length page range leave the page chain.
update public.reading_logs
   set start_page = null, end_page = null
 where pages is null and minutes is not null and end_page is not null
   and start_page is not distinct from end_page;
