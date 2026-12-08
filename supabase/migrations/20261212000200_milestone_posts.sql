-- Milestones: a reading streak reaching 10, 30, 60, 100... days, or a reader's total books read
-- reaching 10, 25, 50, 100... books, posts a celebration to the feed.
-- posts.caption holds 'streak:<days>' or 'books:<count>'.
-- user_milestones remembers what was celebrated, so deleting the post never brings it back.
create table if not exists public.user_milestones (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('streak', 'books')),
  value int not null,
  -- The first day of the streak run (a new run can earn the same streak again); books use 1970-01-01.
  run_start date not null default '1970-01-01',
  post_id uuid references public.posts (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, value, run_start)
);
alter table public.user_milestones enable row level security;
create policy "user_milestones: owner reads" on public.user_milestones for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.user_milestones to authenticated;

create or replace function public.streak_milestones() returns int[] language sql immutable as $$
  select array[10, 30, 60, 100, 150, 200, 365, 500, 730, 1000]
$$;
create or replace function public.book_milestones() returns int[] language sql immutable as $$
  select array[10, 25, 50, 100, 150, 200, 250, 500, 750, 1000]
$$;

-- Awards the highest milestone in p_marks that p_value reached and that isn't celebrated yet,
-- with one post. Lower unclaimed ones are recorded quietly, so a big jump (an import) posts once.
create or replace function public.award_milestone(
  p_user uuid, p_kind text, p_value int, p_run_start date, p_book uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_marks int[] := case p_kind when 'streak' then public.streak_milestones() else public.book_milestones() end;
  v_top int;
  v_post uuid;
begin
  select max(m) into v_top from unnest(v_marks) m
   where m <= p_value
     and not exists (select 1 from public.user_milestones um
                      where um.user_id = p_user and um.kind = p_kind and um.value = m
                        and um.run_start = p_run_start);
  if v_top is null then return; end if;
  insert into public.user_milestones (user_id, kind, value, run_start)
  select p_user, p_kind, m, p_run_start from unnest(v_marks) m where m < v_top
  on conflict do nothing;
  insert into public.user_milestones (user_id, kind, value, run_start)
  values (p_user, p_kind, v_top, p_run_start)
  on conflict do nothing;
  if not found then return; end if;
  insert into public.posts (user_id, kind, book_id, caption)
  values (p_user, 'milestone', p_book, p_kind || ':' || v_top)
  returning id into v_post;
  update public.user_milestones set post_id = v_post
   where user_id = p_user and kind = p_kind and value = v_top and run_start = p_run_start;
end;
$$;
revoke execute on function public.award_milestone(uuid, text, int, date, uuid) from public, anon, authenticated;

-- Streak: when the stored streak grows past a milestone.
create or replace function public.profiles_streak_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_last date;
begin
  if new.streak_days is null or new.streak_days < 10
     or new.streak_days <= coalesce(old.streak_days, 0) then
    return null;
  end if;
  select max(d) into v_last from public.reading_days(new.id) d
   where d <= public.local_today(new.id);
  if v_last is null then return null; end if;
  perform public.award_milestone(new.id, 'streak', new.streak_days, v_last - new.streak_days + 1);
  return null;
end;
$$;
revoke execute on function public.profiles_streak_milestone() from public, anon, authenticated;
drop trigger if exists profiles_streak_milestone on public.profiles;
create trigger profiles_streak_milestone after update of streak_days on public.profiles
  for each row execute function public.profiles_streak_milestone();

-- Books: finishing a book (recently, not an old read added from the past) that brings the
-- total read to a milestone.
create or replace function public.user_books_books_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_total int;
begin
  if not (new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read')) then
    return null;
  end if;
  if new.finished_at is not null and new.finished_at < now() - interval '3 days' then
    return null;
  end if;
  select count(*) into v_total from public.user_books
   where user_id = new.user_id and status = 'read';
  if v_total < 10 then return null; end if;
  perform public.award_milestone(new.user_id, 'books', v_total, '1970-01-01', new.book_id);
  return null;
end;
$$;
revoke execute on function public.user_books_books_milestone() from public, anon, authenticated;
drop trigger if exists user_books_books_milestone on public.user_books;
create trigger user_books_books_milestone after insert or update of status on public.user_books
  for each row execute function public.user_books_books_milestone();
