-- Who can see a book on your shelves: everyone signed in, your followers (as before), or only
-- you. Hidden books still shape your own For you list.
alter table public.user_books
  add column if not exists visibility text not null default 'followers'
  check (visibility in ('public', 'followers', 'private'));

create or replace function public.friend_shelf(p_user uuid)
returns table (
  book_id uuid, status public.shelf_status, rating smallint, favourite boolean,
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
