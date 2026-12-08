-- How many readers saved a book (any shelf) and its average star rating, from our own readers.
-- Totals only: never who.
create index if not exists user_books_book on public.user_books (book_id);

create or replace function public.book_stats(p_book uuid)
returns table (saves integer, reading integer, finished integer, ratings integer, avg_rating numeric)
language sql stable security definer set search_path = public as $$
  select count(*)::integer,
         count(*) filter (where status = 'reading')::integer,
         count(*) filter (where status = 'read')::integer,
         count(rating)::integer,
         round(avg(rating), 1)
  from public.user_books
  where book_id = p_book;
$$;
revoke execute on function public.book_stats(uuid) from public, anon;
grant execute on function public.book_stats(uuid) to authenticated;
