-- search_books matches titles with ilike '%…%', which scanned all ~70k books (over a second
-- per keystroke, and statement timeouts when several searches overlapped). A trigram index
-- lets Postgres answer both halves of the search from indexes.
create extension if not exists pg_trgm with schema extensions;
create index if not exists books_title_trgm on public.books using gin (title extensions.gin_trgm_ops);
analyze public.books;
