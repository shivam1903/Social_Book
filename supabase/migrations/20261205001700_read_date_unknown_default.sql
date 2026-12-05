-- Adding a book as Read without saying when (onboarding favourites, shelf buttons on a book
-- you were not reading) means "don't remember", not "today". Moving a book from Reading to
-- Read, or "Finished it" on the Log screen, still records today.
create or replace function public.user_books_dates()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.status <> 'read' then new.finished_at = null; new.read_precision = null; end if;
  if new.status = 'read' and new.read_precision is null and new.finished_at is null then
    if tg_op = 'UPDATE' and old.status = 'reading' then
      new.read_precision = 'day';
    else
      new.read_precision = 'unknown';
    end if;
  end if;
  if new.read_precision = 'unknown' then
    new.started_at = null; new.finished_at = null;
  else
    if new.status = 'reading' and new.started_at is null then new.started_at = now(); end if;
    if new.status = 'read' and new.finished_at is null then new.finished_at = now(); end if;
  end if;
  if new.started_at is not null and new.finished_at is not null and new.started_at > new.finished_at then
    new.started_at = new.finished_at;
  end if;
  return new;
end;
$$;

-- Books already stamped with the day they were shelved: unless the reader finished them from
-- the Log screen (which posts "finished"), the date was a guess, so clear it.
update public.user_books ub
   set read_precision = 'unknown'
 where ub.status = 'read'
   and ub.read_precision is null
   and not exists (select 1 from public.posts p
                   where p.user_id = ub.user_id and p.book_id = ub.book_id and p.kind = 'finished');
update public.user_books set read_precision = 'day'
 where status = 'read' and read_precision is null and finished_at is not null;
