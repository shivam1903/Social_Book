-- Any title that starts with "Summary", and "Summary and Analysis/Review of …" records.
create or replace function public.book_is_junk(p_title text, p_authors text[])
returns boolean language sql immutable parallel safe as $$
  select coalesce(array_length(p_authors, 1), 0) = 0
    or coalesce(p_title, '') ~* (
      '\[adaptation\]|\(adaptation\)|\(series\)|^novels \(|^short stories \(|^complete works'
      || '|\(\w+ edition\)|\[collection/set\]|box(ed)? set|\yposter\y|\yannual \d{4}|\ybooks? \d+\s*[-–]\s*\d+'
      || '|\ystudy guide\y|\ysparknotes\y|\ycliffs ?notes\y|^summary of\y|^resumen de\y|\ysummary & analysis\y'
      || '|^summary\y|\ysummary (and|&) (analysis|review)\y|\yworkbook\y|\ytracker\y|\yactivity book\y|\ycolou?ring book\y|\ypos pack\y| / ')
    or coalesce(p_authors[1], '') ~* (
      '^book summary$|booknation|sapiens editorial|warner bros|^instaread|^quickread|^readtrepreneur'
      || '|^key notes$|^summary station|^bright summaries|^unknown$|^anonymous$');
$$;

update public.books set junk = public.book_is_junk(title, authors);
update public.books set dup_of = null where junk;
