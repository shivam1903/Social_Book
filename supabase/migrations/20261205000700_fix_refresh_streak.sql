-- Qualify profile columns: they clash with the function's OUT column names.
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
    (select coalesce(array_agg(l.log_date), '{}') from public.reading_logs l where l.user_id = p_user), v_today) s;
  select max(l.log_date) into v_last from public.reading_logs l where l.user_id = p_user;
  update public.profiles p
     set streak_days = v_cur, best_streak = greatest(p.best_streak, v_best), last_log_date = v_last
   where p.id = p_user
  returning p.best_streak into v_stored;
  return query select v_cur, coalesce(v_stored, v_best);
end;
$$;
revoke execute on function public.refresh_streak(uuid) from public, anon, authenticated;
