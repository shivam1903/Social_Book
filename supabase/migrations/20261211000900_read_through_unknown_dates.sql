-- A book marked Read with no date ("read it, not sure when") gets a read-through with no
-- dates, not today's.
create or replace function public.user_books_read_through()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read') then
    insert into public.read_throughs (user_id, book_id, started_on, finished_on)
    values (new.user_id, new.book_id, new.started_at::date, new.finished_at::date);
  elsif new.status = 'read' and tg_op = 'UPDATE'
        and (new.finished_at is distinct from old.finished_at
             or new.started_at is distinct from old.started_at) then
    update public.read_throughs
       set started_on = new.started_at::date,
           finished_on = new.finished_at::date
     where id = (select id from public.read_throughs
                  where user_id = new.user_id and book_id = new.book_id
                  order by finished_on desc nulls last, created_at desc
                  limit 1);
  end if;
  return null;
end;
$$;

-- Undo the today's-date read-throughs that undated Read books picked up since the last change.
update public.read_throughs rt
   set started_on = null, finished_on = null
  from public.user_books ub
 where ub.user_id = rt.user_id and ub.book_id = rt.book_id
   and ub.status = 'read' and ub.finished_at is null
   and rt.finished_on >= date '2026-12-08';
