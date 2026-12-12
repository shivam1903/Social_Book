-- Fix for 20261212100000_bookmark_pages: moving a log to an earlier day found the log itself as
-- the next log and wiped its pages. edit_log now leaves the log out when finding neighbours,
-- and logs hit by this (pages and minutes both empty on a forward bookmark) get their pages back.
-- Undo: re-run the edit_log definition from 20261212100000_bookmark_pages.sql.

-- Edit a log: its day, the page it reached, minutes, note. The log first leaves its old place
-- (the next log then starts where this one started), then fits in at its new place.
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
  select ub.current_page into v_bookmark
    from public.user_books ub where ub.user_id = v_user and ub.book_id = v_old.book_id;

  -- Leave the old place.
  v_old_next := public.next_book_log(v_user, v_old.book_id, v_old.log_date, v_old.created_at, v_old.id);
  if v_old_next.id is not null then
    perform public.restart_log(v_old_next.id, coalesce(v_old.start_page, 0));
  end if;

  -- Neighbours at the new place (fresh reads, so they see the restart above).
  -- Leave this log itself out: moved to an earlier day, it would otherwise be its own next log.
  select * into v_prev from public.reading_logs l
   where l.user_id = v_user and l.book_id = v_old.book_id and l.id <> p_log
     and (l.log_date, l.created_at, l.id) < (v_date, v_old.created_at, v_old.id)
   order by l.log_date desc, l.created_at desc, l.id desc limit 1;
  select * into v_next from public.reading_logs l
   where l.user_id = v_user and l.book_id = v_old.book_id and l.id <> p_log
     and (l.log_date, l.created_at, l.id) > (v_date, v_old.created_at, v_old.id)
   order by l.log_date, l.created_at, l.id limit 1;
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

update public.reading_logs l
   set pages = nullif(greatest(l.end_page - coalesce(l.start_page, 0), 0), 0)
 where l.pages is null and l.minutes is null and l.end_page > coalesce(l.start_page, 0);
