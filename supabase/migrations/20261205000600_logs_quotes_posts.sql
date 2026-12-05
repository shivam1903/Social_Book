-- M3: daily reading logs, streaks, quote photos and feed posts.
create table public.reading_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  log_date date not null,
  pages int check (pages is null or pages between 1 and 2000),
  minutes int check (minutes is null or minutes between 1 and 1440),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  constraint log_has_amount check (pages is not null or minutes is not null)
);
create index reading_logs_user_date on public.reading_logs (user_id, log_date desc);
alter table public.reading_logs enable row level security;
create policy "reading_logs: owner all" on public.reading_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.reading_logs to authenticated;

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  image_path text,
  text text check (char_length(text) <= 2000),
  page int,
  created_at timestamptz not null default now(),
  constraint quote_has_content check (image_path is not null or text is not null)
);
alter table public.quotes enable row level security;
create policy "quotes: owner all" on public.quotes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.quotes to authenticated;

create type public.post_kind as enum ('log', 'quote', 'finished', 'recommended');
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.post_kind not null,
  book_id uuid references public.books (id) on delete cascade,
  log_id uuid references public.reading_logs (id) on delete cascade,
  quote_id uuid references public.quotes (id) on delete cascade,
  caption text check (char_length(caption) <= 500),
  created_at timestamptz not null default now()
);
create index posts_user_created on public.posts (user_id, created_at desc);
alter table public.posts enable row level security;
create policy "posts: owner all" on public.posts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.posts to authenticated;

-- Streak from a set of log dates: consecutive days ending today, or ending
-- yesterday if nothing is logged yet today. Pure, so it is testable with fixed dates.
create or replace function public.streak_from_dates(p_dates date[], p_today date)
returns table (current_streak int, best_streak int)
language sql immutable as $$
  with d as (select distinct x as day from unnest(p_dates) x where x <= p_today),
  runs as (
    select day, day - (row_number() over (order by day))::int as grp from d
  ),
  agg as (
    select grp, count(*)::int as len, max(day) as last_day from runs group by grp
  )
  select
    coalesce((select len from agg where last_day >= p_today - 1 order by last_day desc limit 1), 0),
    coalesce((select max(len) from agg), 0);
$$;

create or replace function public.local_today(p_user uuid)
returns date language sql stable as $$
  select (now() at time zone coalesce(
    (select time_zone from public.profiles where id = p_user), 'UTC'))::date;
$$;

-- Recompute and store a user's streak (security definer: profiles streak
-- columns are not writable from the browser).
create or replace function public.refresh_streak(p_user uuid)
returns table (current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.local_today(p_user);
  v_cur int; v_best int; v_last date;
begin
  select s.current_streak, s.best_streak into v_cur, v_best
  from public.streak_from_dates(
    (select coalesce(array_agg(log_date), '{}') from public.reading_logs where user_id = p_user), v_today) s;
  select max(log_date) into v_last from public.reading_logs where user_id = p_user;
  update public.profiles
     set streak_days = v_cur, best_streak = greatest(best_streak, v_best), last_log_date = v_last
   where id = p_user;
  return query select v_cur, greatest(v_best, (select p.best_streak from public.profiles p where p.id = p_user));
end;
$$;
revoke execute on function public.refresh_streak(uuid) from public, anon, authenticated;

-- One call from the Log screen: insert the log, a feed post, move the book
-- to Reading if needed, and return the new streak.
create or replace function public.log_reading(
  p_book uuid, p_pages int default null, p_minutes int default null,
  p_note text default null, p_log_date date default null)
returns table (log_id uuid, current_streak int, best_streak int)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_log uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  insert into public.reading_logs (user_id, book_id, log_date, pages, minutes, note)
  values (v_user, p_book, coalesce(p_log_date, public.local_today(v_user)), p_pages, p_minutes, nullif(trim(p_note), ''))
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

-- Streak shown on load should reflect missed days even with no new log.
create or replace function public.my_streak()
returns table (current_streak int, best_streak int)
language sql security definer set search_path = public as $$
  select * from public.refresh_streak(auth.uid());
$$;
grant execute on function public.my_streak() to authenticated;
grant execute on function public.streak_from_dates(date[], date) to authenticated;

-- Quote photos: private bucket, each user writes only under their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quotes', 'quotes', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "quotes bucket: owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'quotes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "quotes bucket: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'quotes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "quotes bucket: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'quotes' and (storage.foldername(name))[1] = (select auth.uid())::text);
