-- One book, one row. Open Library often has several "works" for the same book (same title and
-- author, different edition years) plus omnibus, adaptation and foreign-edition records.
-- Every book gets a dedupe key (title before any subtitle + author surname). The first, most
-- complete row for a key is the canonical one; later rows point at it with dup_of and are hidden
-- from search and recommendations. Omnibus/adaptation records are flagged junk and hidden too.
-- Shelves that already point at a hidden row keep working.

create or replace function public.book_dedupe_key(p_title text, p_authors text[])
returns text language sql immutable parallel safe as $$
  select nullif(
    trim(regexp_replace(
      regexp_replace(
        split_part(split_part(split_part(split_part(lower(coalesce(p_title, '')), ':', 1), '(', 1), '[', 1), ' / ', 1),
        '^(the|a|an)\s+', ''),
      '[^[:alnum:]]+', ' ', 'g')),
    '')
    || '|' ||
    coalesce(regexp_replace(regexp_replace(lower(coalesce(p_authors[1], '')), '^.*\s', ''), '[^[:alnum:]]+', '', 'g'), '');
$$;

create or replace function public.book_is_junk(p_title text)
returns boolean language sql immutable parallel safe as $$
  select coalesce(p_title, '') ~* (
    '\[adaptation\]|\(adaptation\)|\(series\)|^novels \(|^short stories \(|^complete works'
    || '|\(\w+ edition\)|box(ed)? set|\bposter\b|\bannual \d{4}|\bbooks? \d+\s*[-–]\s*\d+|\bstudy guide\b'
    || '|\bsparknotes\b|\bcliffs ?notes\b|\bsummary of\b| / ')
$$;

alter table public.books
  add column dedupe_key text,
  add column dup_of uuid references public.books (id) on delete set null,
  add column junk boolean not null default false;
create index books_dedupe_key on public.books (dedupe_key) where dup_of is null and not junk;

update public.books set dedupe_key = public.book_dedupe_key(title, authors), junk = public.book_is_junk(title);

-- Existing duplicates: keep the row with a vector, a cover, then the most readers.
with ranked as (
  select id, dedupe_key,
         first_value(id) over (
           partition by dedupe_key
           order by (embedding is not null) desc, (cover_url is not null) desc, popularity desc, created_at
         ) as keep
  from public.books
  where dedupe_key is not null and not junk
)
update public.books b set dup_of = r.keep
from ranked r
where b.id = r.id and r.keep <> r.id;

-- New rows (every insert path: functions, scripts, bulk import) get the same treatment.
create or replace function public.books_dedupe()
returns trigger language plpgsql set search_path = public as $$
begin
  new.dedupe_key := public.book_dedupe_key(new.title, new.authors);
  new.junk := public.book_is_junk(new.title);
  if tg_op = 'INSERT' and new.dedupe_key is not null and not new.junk and new.dup_of is null then
    select b.id into new.dup_of
    from public.books b
    where b.dedupe_key = new.dedupe_key and b.dup_of is null and not b.junk and b.id <> new.id
    limit 1;
  end if;
  return new;
end;
$$;
create trigger books_dedupe before insert or update of title, authors on public.books
  for each row execute function public.books_dedupe();

-- Search, recommendations and Discover only see canonical books.
create or replace function public.search_books(p_query text, p_limit int default 12)
returns setof public.books
language sql stable set search_path = public, extensions as $$
  select b.*
  from public.books b,
       websearch_to_tsquery('simple', p_query) q
  where (b.search @@ q or b.title ilike '%' || p_query || '%')
    and b.dup_of is null and not b.junk
  order by ts_rank(b.search, q) desc, b.popularity desc
  limit least(p_limit, 30);
$$;

create or replace function public.match_books(
  p_user uuid, p_vector extensions.vector(384), p_limit int default 200)
returns table (id uuid, title text, authors text[], subjects text[], similarity real, embedding text)
language sql stable set search_path = public, extensions as $$
  select b.id, b.title, b.authors, b.subjects,
         (1 - (b.embedding <=> p_vector))::real, b.embedding::text
  from public.books b
  where b.embedding is not null and b.dup_of is null and not b.junk
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = b.id or s.dup_of = b.id))
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector
  limit least(p_limit, 500);
$$;

create or replace function public.match_books_where(
  p_user uuid, p_vector extensions.vector(384), p_patterns text[] default null, p_limit int default 150)
returns table (id uuid, title text, authors text[], subjects text[], popularity int,
               similarity real, embedding text)
language sql stable set search_path = public, extensions as $$
  select b.id, b.title, b.authors, b.subjects, b.popularity,
         (1 - (b.embedding <=> p_vector))::real, b.embedding::text
  from public.books b
  where b.embedding is not null and b.dup_of is null and not b.junk
    and (p_patterns is null or exists (
      select 1 from unnest(b.subjects) s, unnest(p_patterns) p where s ilike p))
    and not exists (select 1 from public.user_books u join public.books s on s.id = u.book_id
                    where u.user_id = p_user and (u.book_id = b.id or s.dup_of = b.id))
    and not exists (select 1 from public.dismissed_books d where d.user_id = p_user and d.book_id = b.id)
  order by b.embedding <=> p_vector
  limit least(p_limit, 400);
$$;

-- Readers of a duplicate row count toward the canonical book.
create or replace function public.popular_books(p_days int default 30, p_limit int default 12)
returns table (id uuid, title text, authors text[], cover_url text, readers int)
language sql stable security definer set search_path = public as $$
  select c.id, c.title, c.authors, c.cover_url, count(distinct ub.user_id)::int as readers
  from public.user_books ub
  join public.books b on b.id = ub.book_id
  join public.books c on c.id = coalesce(b.dup_of, b.id)
  where ub.updated_at >= now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
    and not c.junk
  group by c.id
  order by readers desc, max(ub.updated_at) desc
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;
