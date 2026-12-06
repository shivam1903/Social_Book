-- "Paulo Coelho (Author)" should key as Coelho, not "author": drop a bracketed role from the first
-- author before taking the surname. Recompute keys and duplicates.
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
    coalesce(regexp_replace(regexp_replace(trim(regexp_replace(lower(coalesce(p_authors[1], '')), '\s*[(\[].*$', '')),
                                           '^.*\s', ''), '[^[:alnum:]]+', '', 'g'), '');
$$;

update public.books set dedupe_key = public.book_dedupe_key(title, authors)
where dedupe_key is distinct from public.book_dedupe_key(title, authors);
select public.recompute_book_dups();
