-- Undo 20261212400000_bookmark_social.sql (run by hand, then record it in a new migration).
-- Drops the reading_milestones table, so follower progress notifications are lost.
begin;
drop function if exists public.progress_notifications(int);
drop trigger if exists user_books_finished_milestone on public.user_books;
drop function if exists public.user_books_finished_milestone();
drop trigger if exists user_books_half_milestone on public.user_books;
drop function if exists public.user_books_half_milestone();
drop table if exists public.reading_milestones;
drop function if exists public.friend_shelf(uuid);

create function public.friend_shelf(p_user uuid)
returns table (
  book_id uuid, status public.shelf_status, rating numeric, favourite boolean,
  read_precision text, started_at timestamptz, finished_at timestamptz, updated_at timestamptz,
  book jsonb
)
language sql stable security definer set search_path = public as $$
  select ub.book_id, ub.status, ub.rating, ub.favourite, ub.read_precision,
         ub.started_at, ub.finished_at, ub.updated_at,
         jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors,
                            'cover_url', b.cover_url, 'ol_work_key', b.ol_work_key)
  from public.user_books ub
  join public.books b on b.id = ub.book_id
  where ub.user_id = p_user
    and (p_user = auth.uid()
         or ub.visibility = 'public'
         or (ub.visibility = 'followers' and public.can_see(p_user)))
  order by ub.updated_at desc
  limit 1000;
$$;
revoke execute on function public.friend_shelf(uuid) from public, anon;
grant execute on function public.friend_shelf(uuid) to authenticated;
create or replace function public.feed_for(
  p_before timestamptz default now(), p_limit int default 20, p_author uuid default null)
returns table (
  id uuid, kind public.post_kind, created_at timestamptz, caption text,
  author jsonb, book jsonb, log jsonb, quote jsonb,
  kudos_count int, comment_count int, i_kudoed boolean, rating numeric)
language sql stable security invoker set search_path = public as $$
  select p.id, p.kind, p.created_at, p.caption,
    (select jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name,
                               'avatar_url', a.avatar_url)
       from public.public_profiles a where a.id = p.user_id),
    (select jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors, 'cover_url', b.cover_url)
       from public.books b where b.id = p.book_id),
    (select jsonb_build_object('id', l.id, 'pages', l.pages, 'minutes', l.minutes, 'note', l.note,
                               'log_date', l.log_date, 'end_page', l.end_page)
       from public.reading_logs l where l.id = p.log_id),
    (select jsonb_build_object('text', q.text, 'image_path', q.image_path, 'page', q.page)
       from public.quotes q where q.id = p.quote_id),
    (select count(*)::int from public.kudos k where k.post_id = p.id),
    (select count(*)::int from public.comments c where c.post_id = p.id),
    exists (select 1 from public.kudos k where k.post_id = p.id and k.user_id = auth.uid()),
    p.rating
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
revoke execute on function public.feed_for(timestamptz, int, uuid) from public, anon;
grant execute on function public.feed_for(timestamptz, int, uuid) to authenticated;
commit;
