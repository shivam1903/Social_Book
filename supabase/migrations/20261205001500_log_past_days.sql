-- Logging a session for an earlier day: allowed up to 30 days back, never in the future.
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
