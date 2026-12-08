-- "Most-read books" (order by popularity desc limit n) had no index: with ~100k books it became a
-- parallel scan of the whole table, past the statement timeout when the table is not cached.
-- This index serves it with or without the dup_of / junk / cover_url / subjects filters (the most
-- read books nearly all pass them, so the scan stops after a few rows). About 2 MB.
create index if not exists books_popularity on public.books (popularity desc);
analyze public.books;
