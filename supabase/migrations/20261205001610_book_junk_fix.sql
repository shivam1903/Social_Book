-- Fix and widen the junk rules from 20261205001600: Postgres regexes spell a word boundary \y
-- (\b is a backspace there), and the author also tells us a lot: summary mills, film studios and
-- records with no author at all are not books readers mean.

create or replace function public.book_is_junk(p_title text, p_authors text[])
returns boolean language sql immutable parallel safe as $$
  select coalesce(array_length(p_authors, 1), 0) = 0
    or coalesce(p_title, '') ~* (
      '\[adaptation\]|\(adaptation\)|\(series\)|^novels \(|^short stories \(|^complete works'
      || '|\(\w+ edition\)|\[collection/set\]|box(ed)? set|\yposter\y|\yannual \d{4}|\ybooks? \d+\s*[-–]\s*\d+'
      || '|\ystudy guide\y|\ysparknotes\y|\ycliffs ?notes\y|^summary of\y|^resumen de\y|\ysummary & analysis\y'
      || '|\yactivity book\y|\ycolou?ring book\y|\ypos pack\y| / ')
    or coalesce(p_authors[1], '') ~* (
      '^book summary$|booknation|sapiens editorial|warner bros|^instaread|^quickread|^readtrepreneur'
      || '|^summary station|^bright summaries|^unknown$|^anonymous$');
$$;

create or replace function public.books_dedupe()
returns trigger language plpgsql set search_path = public as $$
begin
  new.dedupe_key := public.book_dedupe_key(new.title, new.authors);
  new.junk := public.book_is_junk(new.title, new.authors);
  if tg_op = 'INSERT' and new.dedupe_key is not null and not new.junk and new.dup_of is null then
    select b.id into new.dup_of
    from public.books b
    where b.dedupe_key = new.dedupe_key and b.dup_of is null and not b.junk and b.id <> new.id
    limit 1;
  end if;
  return new;
end;
$$;
drop function public.book_is_junk(text);

update public.books set junk = public.book_is_junk(title, authors);

-- A duplicate whose canonical row turned out to be junk becomes canonical itself, then
-- duplicates are worked out again among the rows that are left.
update public.books set dup_of = null where dup_of in (select id from public.books where junk);
update public.books set dup_of = null where junk;
with ranked as (
  select id,
         first_value(id) over (
           partition by dedupe_key
           order by (embedding is not null) desc, (cover_url is not null) desc, popularity desc, created_at
         ) as keep
  from public.books
  where dedupe_key is not null and not junk
)
update public.books b set dup_of = r.keep
from ranked r
where b.id = r.id and r.keep <> r.id and b.dup_of is distinct from r.keep;

-- Search: an exact title first, then the books most people read.
create or replace function public.search_books(p_query text, p_limit int default 12)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  select b.*
  from public.books b,
       websearch_to_tsquery('simple', p_query) q
  where (b.search @@ q or b.title ilike '%' || p_query || '%')
    and b.dup_of is null and not b.junk
  order by
    (split_part(b.dedupe_key, '|', 1) = split_part(public.book_dedupe_key(p_query, null), '|', 1)) desc,
    b.popularity desc,
    ts_rank(b.search, q) desc
  limit least(p_limit, 30);
$$;
