-- Finishing the book that reaches this year's goal posts a "goal reached" banner to the feed,
-- once a year. caption holds the goal, e.g. '24'.
create or replace function public.user_books_goal_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_goal int;
  v_done int;
begin
  if not (new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read')) then
    return null;
  end if;
  if new.finished_at is null or new.finished_at < date_trunc('year', now()) then
    return null;
  end if;
  select yearly_goal into v_goal from public.profiles
   where id = new.user_id and goal_year = extract(year from now())::int;
  if v_goal is null then return null; end if;
  select count(*) into v_done from public.user_books
   where user_id = new.user_id and status = 'read' and finished_at >= date_trunc('year', now());
  if v_done >= v_goal and not exists (
    select 1 from public.posts
     where user_id = new.user_id and kind = 'goal' and created_at >= date_trunc('year', now())
  ) then
    insert into public.posts (user_id, kind, book_id, caption)
    values (new.user_id, 'goal', new.book_id, v_goal::text);
  end if;
  return null;
end;
$$;
revoke execute on function public.user_books_goal_post() from public, anon, authenticated;
create trigger user_books_goal_post after insert or update of status on public.user_books
  for each row execute function public.user_books_goal_post();
