-- Moods and tags readers give a book. Your own picks are private; every reader sees the
-- totals ("Cozy, 12 readers") without seeing who.
create table public.book_tags (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  kind text not null check (kind in ('mood', 'tag')),
  label text not null check (char_length(label) between 1 and 30 and label = btrim(label)),
  created_at timestamptz not null default now(),
  primary key (user_id, book_id, kind, label)
);
create index book_tags_book on public.book_tags (book_id, kind, label);

alter table public.book_tags enable row level security;
create policy "book_tags: owner all" on public.book_tags for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, delete on public.book_tags to authenticated;

create or replace function public.book_tag_counts(p_book uuid)
returns table (kind text, label text, readers integer)
language sql stable security definer set search_path = public as $$
  select t.kind, t.label, count(*)::integer as readers
  from public.book_tags t
  where t.book_id = p_book
  group by t.kind, t.label
  order by count(*) desc, t.label
  limit 40;
$$;
revoke execute on function public.book_tag_counts(uuid) from public, anon;
grant execute on function public.book_tag_counts(uuid) to authenticated;
