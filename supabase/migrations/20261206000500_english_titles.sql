-- English titles. Open Library names many works by their original-language title ("O Alquimista");
-- we show the English edition's title instead and keep the original in original_title. Works with
-- no English edition at all are flagged foreign_only and hidden like junk records.
alter table public.books
  add column original_title text,
  add column foreign_only boolean not null default false;

create or replace function public.books_dedupe()
returns trigger language plpgsql set search_path = public as $$
begin
  new.dedupe_key := public.book_dedupe_key(new.title, new.authors);
  new.junk := public.book_is_junk(new.title, new.authors) or new.foreign_only;
  if tg_op = 'INSERT' and new.dedupe_key is not null and not new.junk and new.dup_of is null then
    select b.id into new.dup_of
    from public.books b
    where b.dedupe_key = new.dedupe_key and b.dup_of is null and not b.junk and b.id <> new.id
    limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists books_dedupe on public.books;
create trigger books_dedupe before insert or update of title, authors, foreign_only on public.books
  for each row execute function public.books_dedupe();

-- Work out duplicates again after titles change (renaming "O Alquimista" to "The Alchemist" can
-- make it the same book as another "The Alchemist" row). Keeps the row with a vector, a cover,
-- then the most readers. Service role only.
create or replace function public.recompute_book_dups()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.books set dup_of = null where dup_of in (select id from public.books where junk);
  with ranked as (
    select id,
           first_value(id) over (
             partition by dedupe_key
             order by (embedding is not null) desc, (cover_url is not null) desc, popularity desc, created_at
           ) as keep
    from public.books
    where dedupe_key is not null and not junk
  )
  update public.books b set dup_of = case when r.keep = r.id then null else r.keep end
  from ranked r
  where b.id = r.id and b.dup_of is distinct from (case when r.keep = r.id then null else r.keep end);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.recompute_book_dups() from public, anon, authenticated;
grant execute on function public.recompute_book_dups() to service_role;
