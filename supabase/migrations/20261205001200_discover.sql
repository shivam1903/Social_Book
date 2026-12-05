-- Discover content for the feed, so it is never empty without friends.

-- Books most shelved on Social Book lately. Aggregate counts only; no user ids leave the function.
create or replace function public.popular_books(p_days int default 30, p_limit int default 12)
returns table (id uuid, title text, authors text[], cover_url text, readers int)
language sql stable security definer set search_path = public as $$
  select b.id, b.title, b.authors, b.cover_url, count(distinct ub.user_id)::int as readers
  from public.user_books ub
  join public.books b on b.id = ub.book_id
  where ub.updated_at >= now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
  group by b.id
  order by readers desc, max(ub.updated_at) desc
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;
revoke execute on function public.popular_books(int, int) from public, anon;
grant execute on function public.popular_books(int, int) to authenticated;

-- Cached outside lists (Open Library trending, new releases), refreshed by the discover function.
create table public.discover_lists (
  key text primary key,
  book_ids uuid[] not null default '{}',
  fetched_at timestamptz not null default now()
);
alter table public.discover_lists enable row level security;
create policy "discover_lists: signed-in read" on public.discover_lists
  for select to authenticated using (true);
grant select on public.discover_lists to authenticated;
grant all on public.discover_lists to service_role;
