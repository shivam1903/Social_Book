-- Signup funnel: remember how far each reader got through onboarding, whether they skipped
-- the optional chapters, and when they first logged and first posted. Only the owner reads
-- their own row (profiles RLS); totals come from signup_funnel(), for the service role only.
alter table public.profiles
  -- Furthest onboarding chapter opened: 1 to 6, 7 once finished. Never goes back down.
  add column if not exists onboarding_step smallint not null default 1
    check (onboarding_step between 1 and 7),
  -- The chapter where the reader chose "skip the rest"; null if they went to the end.
  add column if not exists onboarding_skipped_from smallint
    check (onboarding_skipped_from between 1 and 6),
  add column if not exists onboarded_at timestamptz,
  add column if not exists first_log_at timestamptz,
  add column if not exists first_post_at timestamptz;

grant update (onboarding_step, onboarding_skipped_from) on public.profiles to authenticated;

-- Backfill. Finished readers are at 7. For the rest, infer the chapter from what they saved:
-- a goal or reading habits means chapter 3 was done, genres mean chapter 2, a username chapter 1.
update public.profiles set onboarding_step = case
    when onboarded then 7
    when yearly_goal is not null or cardinality(reading_formats) > 0 or reading_frequency is not null then 4
    when cardinality(genres) > 0 then 3
    when username is not null then 2
    else 1
  end;
update public.profiles p set first_log_at = l.first
  from (select user_id, min(created_at) as first from public.reading_logs group by user_id) l
  where l.user_id = p.id;
update public.profiles p set first_post_at = s.first
  from (select user_id, min(created_at) as first from public.posts group by user_id) s
  where s.user_id = p.id;

-- Keep the step monotonic and stamp the finish time.
create or replace function public.profiles_onboarding_progress()
returns trigger language plpgsql set search_path = public as $$
begin
  new.onboarding_step := greatest(old.onboarding_step, new.onboarding_step);
  if new.onboarded and not old.onboarded then
    new.onboarding_step := 7;
    new.onboarded_at := coalesce(old.onboarded_at, now());
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_onboarding_progress on public.profiles;
create trigger profiles_onboarding_progress before update of onboarding_step, onboarded
  on public.profiles for each row execute function public.profiles_onboarding_progress();

-- First log and first post, stamped once.
create or replace function public.stamp_first_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'reading_logs' then
    update public.profiles set first_log_at = now()
      where id = new.user_id and first_log_at is null;
  else
    update public.profiles set first_post_at = now()
      where id = new.user_id and first_post_at is null;
  end if;
  return null;
end;
$$;
revoke execute on function public.stamp_first_activity() from public, anon, authenticated;
drop trigger if exists reading_logs_first_log on public.reading_logs;
create trigger reading_logs_first_log after insert on public.reading_logs
  for each row execute function public.stamp_first_activity();
drop trigger if exists posts_first_post on public.posts;
create trigger posts_first_post after insert on public.posts
  for each row execute function public.stamp_first_activity();

-- Funnel totals for real readers: sample readers (is_demo) and test accounts are left out.
create or replace function public.signup_funnel(p_since timestamptz default null)
returns table (step_order int, step text, readers int)
language sql stable security definer set search_path = public as $$
  with r as (
    select p.* from public.profiles p
    join auth.users u on u.id = p.id
    where not p.is_demo
      and u.email not like '%@example.com'
      and u.email not like '%@demo.socialbook.invalid'
      and (p_since is null or p.created_at >= p_since)
  )
  select * from (values
    (0, 'Signed up', (select count(*) from r)::int),
    (1, 'Ch 1 name', (select count(*) from r where onboarding_step >= 1)::int),
    (2, 'Ch 2 reading flavour', (select count(*) from r where onboarding_step >= 2)::int),
    (3, 'Ch 3 yearly goal', (select count(*) from r where onboarding_step >= 3)::int),
    (4, 'Ch 4 bookshelf', (select count(*) from r where onboarding_step >= 4)::int),
    (5, 'Ch 5 socials', (select count(*) from r where onboarding_step >= 5)::int),
    (6, 'Ch 6 reading crew', (select count(*) from r where onboarding_step >= 6)::int),
    (7, 'Finished onboarding', (select count(*) from r where onboarded)::int),
    (8, 'Skipped the optional chapters', (select count(*) from r where onboarding_skipped_from is not null)::int),
    (9, 'First reading log', (select count(*) from r where first_log_at is not null)::int),
    (10, 'First post', (select count(*) from r where first_post_at is not null)::int)
  ) as t(step_order, step, readers);
$$;
revoke execute on function public.signup_funnel(timestamptz) from public, anon, authenticated;
grant execute on function public.signup_funnel(timestamptz) to service_role;
