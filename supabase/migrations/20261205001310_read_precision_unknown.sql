-- "I don't remember when": a past read with no dates, so it doesn't count as finished today.
alter table public.user_books drop constraint user_books_read_precision_check;
alter table public.user_books add constraint user_books_read_precision_check
  check (read_precision in ('day', 'month', 'range', 'unknown'));

create or replace function public.user_books_dates()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.read_precision = 'unknown' then
    new.started_at = null; new.finished_at = null;
  else
    if new.status = 'reading' and new.started_at is null then new.started_at = now(); end if;
    if new.status = 'read' and new.finished_at is null then new.finished_at = now(); end if;
  end if;
  if new.status <> 'read' then new.finished_at = null; new.read_precision = null; end if;
  if new.started_at is not null and new.finished_at is not null and new.started_at > new.finished_at then
    new.started_at = new.finished_at;
  end if;
  return new;
end;
$$;
