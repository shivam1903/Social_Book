-- The embedding backfill takes the most-read canonical books that still have no vector.
-- With 70k books that query needs its own index to stay under the statement timeout.
create index if not exists books_embed_queue on public.books (popularity desc)
  where embedding is null and dup_of is null and not junk;
