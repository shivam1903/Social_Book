-- M4: follows, public profile view, follower-visible posts, kudos, comments, feed.
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint no_self_follow check (follower_id <> followee_id)
);
create index follows_followee on public.follows (followee_id);
alter table public.follows enable row level security;
create policy "follows: signed-in read" on public.follows for select to authenticated using (true);
create policy "follows: follow as self" on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()));
create policy "follows: unfollow as self" on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()));
grant select, insert, delete on public.follows to authenticated;

-- True when the caller follows p_author (or is p_author).
create or replace function public.can_see(p_author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_author = auth.uid()
      or exists (select 1 from public.follows where follower_id = auth.uid() and followee_id = p_author);
$$;
grant execute on function public.can_see(uuid) to authenticated;

create or replace function public.are_mutuals(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.follows where follower_id = p_a and followee_id = p_b)
     and exists (select 1 from public.follows where follower_id = p_b and followee_id = p_a);
$$;
grant execute on function public.are_mutuals(uuid, uuid) to authenticated;

-- Public face of a profile: no taste vector, no time zone.
create view public.public_profiles with (security_barrier) as
  select id, username, display_name, avatar_url, streak_days, best_streak, last_log_date, created_at
  from public.profiles where username is not null;
grant select on public.public_profiles to authenticated;

-- Followers can read an author's posts and the logs/quotes behind them.
create policy "posts: followers read" on public.posts for select to authenticated
  using (public.can_see(user_id));
create policy "reading_logs: followers read" on public.reading_logs for select to authenticated
  using (public.can_see(user_id));
create policy "quotes: followers read" on public.quotes for select to authenticated
  using (public.can_see(user_id));
create policy "quotes bucket: followers read" on storage.objects for select to authenticated
  using (bucket_id = 'quotes' and public.can_see(((storage.foldername(name))[1])::uuid));

create table public.kudos (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.kudos enable row level security;
create policy "kudos: visible with post" on public.kudos for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "kudos: give as self on visible post" on public.kudos for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "kudos: take back own" on public.kudos for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.kudos to authenticated;

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post on public.comments (post_id, created_at);
alter table public.comments enable row level security;
create policy "comments: visible with post" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "comments: write as self on visible post" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "comments: delete own" on public.comments for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.comments to authenticated;

-- One query for the feed. security invoker: RLS decides which posts appear.
-- p_author null = people I follow plus me; otherwise only that author.
create or replace function public.feed_for(
  p_before timestamptz default now(), p_limit int default 20, p_author uuid default null)
returns table (
  id uuid, kind public.post_kind, created_at timestamptz, caption text,
  author jsonb, book jsonb, log jsonb, quote jsonb,
  kudos_count int, comment_count int, i_kudoed boolean)
language sql stable security invoker set search_path = public as $$
  select p.id, p.kind, p.created_at, p.caption,
    (select jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name,
                               'avatar_url', a.avatar_url)
       from public.public_profiles a where a.id = p.user_id),
    (select jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
       from public.books b where b.id = p.book_id),
    (select jsonb_build_object('pages', l.pages, 'minutes', l.minutes, 'note', l.note, 'log_date', l.log_date)
       from public.reading_logs l where l.id = p.log_id),
    (select jsonb_build_object('text', q.text, 'image_path', q.image_path, 'page', q.page)
       from public.quotes q where q.id = p.quote_id),
    (select count(*)::int from public.kudos k where k.post_id = p.id),
    (select count(*)::int from public.comments c where c.post_id = p.id),
    exists (select 1 from public.kudos k where k.post_id = p.id and k.user_id = auth.uid())
  from public.posts p
  where p.created_at < coalesce(p_before, now())
    and (
      (p_author is null and (p.user_id = auth.uid()
         or p.user_id in (select followee_id from public.follows where follower_id = auth.uid())))
      or p.user_id = p_author
    )
  order by p.created_at desc
  limit least(coalesce(p_limit, 20), 50);
$$;
grant execute on function public.feed_for(timestamptz, int, uuid) to authenticated;

-- Profile stats any signed-in user can see (aggregates only).
create or replace function public.profile_stats(p_user uuid)
returns table (books_this_year int, pages_this_month int, current_streak int, followers int, following int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.user_books
      where user_id = p_user and status = 'read'
        and finished_at >= date_trunc('year', now())),
    (select coalesce(sum(pages), 0)::int from public.reading_logs
      where user_id = p_user and log_date >= date_trunc('month', now())::date),
    (select case when last_log_date >= public.local_today(p_user) - 1 then streak_days else 0 end
       from public.profiles where id = p_user),
    (select count(*)::int from public.follows where followee_id = p_user),
    (select count(*)::int from public.follows where follower_id = p_user);
$$;
grant execute on function public.profile_stats(uuid) to authenticated;
