-- Bookmark gaps: a reader's own page count for their edition (G3). log_reading reports
-- page_count as that override when set, so "last page" and % read follow your copy.
-- Undo: supabase/rollbacks/20261212300000_bookmark_gaps_down.sql

alter table public.user_books
  add column if not exists page_count_override int
    check (page_count_override is null or page_count_override between 1 and 20000);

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
  v_override int;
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
  -- Your edition's page count wins over the catalogue's.
  select nullif(ub.current_page, 0), ub.status, ub.page_count_override
    into v_bookmark, v_status, v_override
    from public.user_books ub where ub.user_id = v_user and ub.book_id = p_book;
  v_total := coalesce(v_override, v_total);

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

