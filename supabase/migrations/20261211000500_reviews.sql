-- Reviews you choose to share: shown on the book's page (to whoever can see that shelf entry)
-- and as a feed post carrying your star rating.

alter table public.user_books add column if not exists review_shared boolean not null default false;
alter table public.posts add column if not exists rating numeric(2, 1)
  check (rating is null or (rating between 0.5 and 5 and rating * 2 = floor(rating * 2)));

-- The feed now returns each post's rating (null for most posts).
drop function if exists public.feed_for(timestamptz, int, uuid);
create function public.feed_for(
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
    (select jsonb_build_object('id', l.id, 'pages', l.pages, 'minutes', l.minutes, 'note', l.note, 'log_date', l.log_date)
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

-- Shared reviews of one book, newest first. Same rule as the shelf: everyone, followers, or you.
create or replace function public.book_reviews(p_book uuid)
returns table (user_id uuid, author jsonb, rating numeric, review text, status public.shelf_status,
               updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select ub.user_id,
         jsonb_build_object('username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url),
         ub.rating, ub.review, ub.status, ub.updated_at
  from public.user_books ub
  join public.profiles p on p.id = ub.user_id
  where ub.book_id = p_book
    and ub.review_shared
    and ub.review is not null
    and (ub.user_id = auth.uid()
         or ub.visibility = 'public'
         or (ub.visibility = 'followers' and public.can_see(ub.user_id)))
  order by ub.updated_at desc
  limit 20;
$$;
revoke execute on function public.book_reviews(uuid) from public, anon;
grant execute on function public.book_reviews(uuid) to authenticated;
