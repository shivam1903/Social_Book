-- Demo readers share their shelves with everyone, so new readers have someone to discover.
update public.user_books ub set visibility = 'public'
from auth.users u
where u.id = ub.user_id and u.email like '%@demo.socialbook.invalid';

-- Reader cards: the books you may see from each reader (newest first, with covers), how many
-- of their visible books are on Read, and their follower count.
create or replace function public.reader_cards(p_ids uuid[])
returns table (user_id uuid, books_read int, followers int, covers jsonb)
language sql stable security definer set search_path = public as $$
  select p.id,
    (select count(*)::int from public.user_books ub
      where ub.user_id = p.id and ub.status = 'read'
        and (ub.visibility = 'public' or (ub.visibility = 'followers' and public.can_see(p.id)))),
    (select count(*)::int from public.follows f where f.followee_id = p.id),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'cover_url', c.cover_url) order by c.at desc)
      from (
        select b.id, b.title, b.cover_url, ub.updated_at as at
        from public.user_books ub
        join public.books b on b.id = ub.book_id
        where ub.user_id = p.id and b.cover_url is not null and ub.status in ('read', 'reading')
          and (ub.visibility = 'public' or (ub.visibility = 'followers' and public.can_see(p.id)))
        order by ub.updated_at desc
        limit 7
      ) c
    ), '[]'::jsonb)
  from public.profiles p
  where p.id = any(p_ids[1:50]);
$$;
revoke all on function public.reader_cards(uuid[]) from public, anon;
grant execute on function public.reader_cards(uuid[]) to authenticated;
