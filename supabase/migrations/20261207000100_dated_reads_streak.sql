-- Past reads added with exact dates count as reading days: an exact day counts that day, a
-- date range counts every day in it (up to a year). Reads with only a month, or no dates, don't.
create or replace function public.reading_days(p_user uuid)
returns setof date language sql stable security definer set search_path = public as $$
  with tz as (select coalesce((select time_zone from public.profiles where id = p_user), 'UTC') as z)
  select l.log_date from public.reading_logs l where l.user_id = p_user
  union
  select (ub.finished_at at time zone tz.z)::date
    from public.user_books ub, tz
   where ub.user_id = p_user and ub.status = 'read' and ub.read_precision = 'day'
     and ub.finished_at is not null
  union
  select g::date
    from public.user_books ub, tz,
         generate_series((ub.started_at at time zone tz.z)::date,
                         (ub.finished_at at time zone tz.z)::date, interval '1 day') g
   where ub.user_id = p_user and ub.status = 'read' and ub.read_precision = 'range'
     and ub.started_at is not null and ub.finished_at is not null
     and ub.finished_at - ub.started_at <= interval '366 days';
$$;
revoke execute on function public.reading_days(uuid) from public, anon, authenticated;

create or replace function public.refresh_streak(p_user uuid)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_today date := public.local_today(p_user);
  v_cur int; v_best int; v_last date; v_stored int;
begin
  select s.current_streak, s.best_streak into v_cur, v_best
  from public.streak_from_dates(
    (select coalesce(array_agg(d), '{}') from public.reading_days(p_user) d), v_today) s;
  select max(l.log_date) into v_last from public.reading_logs l where l.user_id = p_user;
  -- best_streak is recomputed rather than only raised, so removing a dated read can lower it.
  update public.profiles p
     set streak_days = v_cur, best_streak = v_best, last_log_date = v_last
   where p.id = p_user
  returning p.best_streak into v_stored;
  return query select v_cur, coalesce(v_stored, v_best);
end;
$$;
revoke execute on function public.refresh_streak(uuid) from public, anon, authenticated;

-- Shelf changes that add or move reading days refresh the stored streak.
create or replace function public.user_books_refresh_streak()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_streak(coalesce(new.user_id, old.user_id));
  return null;
end;
$$;
drop trigger if exists user_books_refresh_streak on public.user_books;
create trigger user_books_refresh_streak
  after insert or delete or update of status, read_precision, started_at, finished_at
  on public.user_books for each row execute function public.user_books_refresh_streak();

select public.refresh_streak(id) from public.profiles;
