-- Edit or delete a reading log you already made. The feed post follows the log (its caption is
-- the note; deleting the log deletes the post), and the streak is worked out again.
-- A log can move to any day from 30 days back (or its own original day, if older) up to today.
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
