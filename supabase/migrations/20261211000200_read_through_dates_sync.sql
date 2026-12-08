-- Changing the dates of a book on the Read shelf also moves its latest read-through.
create or replace function public.user_books_read_through()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read') then
    insert into public.read_throughs (user_id, book_id, started_on, finished_on)
    values (new.user_id, new.book_id,
            least(new.started_at, coalesce(new.finished_at, now()))::date,
            coalesce(new.finished_at, now())::date);
  elsif new.status = 'read' and tg_op = 'UPDATE'
        and (new.finished_at is distinct from old.finished_at
             or new.started_at is distinct from old.started_at) then
    update public.read_throughs
       set started_on = least(new.started_at, coalesce(new.finished_at, now()))::date,
           finished_on = coalesce(new.finished_at, now())::date
     where id = (select id from public.read_throughs
                  where user_id = new.user_id and book_id = new.book_id
                  order by finished_on desc nulls last, created_at desc
                  limit 1);
  end if;
  return null;
end;
$$;

drop trigger if exists user_books_read_through on public.user_books;
create trigger user_books_read_through
  after insert or update of status, started_at, finished_at on public.user_books
  for each row execute function public.user_books_read_through();
