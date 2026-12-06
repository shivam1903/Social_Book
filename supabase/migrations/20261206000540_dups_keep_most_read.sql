-- Keep the most-read row of each duplicate group, whether or not it has a vector yet: the
-- renamed Alchemist (popularity 141) lost its vector on rename, so the earlier order kept a
-- 13-reader "Paulo Coelho (Author)" copy instead. scripts/embed-local.ts fills missing vectors
-- for canonical rows afterwards.
create or replace function public.recompute_book_dups()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.books set dup_of = null where dup_of in (select id from public.books where junk);
  with ranked as (
    select id,
           first_value(id) over (
             partition by dedupe_key
             order by popularity desc nulls last, (cover_url is not null) desc,
                      (embedding is not null) desc, created_at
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

select public.recompute_book_dups();
