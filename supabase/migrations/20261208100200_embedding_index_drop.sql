-- Step 1 of 3 moving books.embedding to half precision (halfvec), which halves the vectors
-- and their index (about 120 MB on 70k books). Dropping the old index first, in its own
-- migration, frees its 140 MB before the column is rewritten, so the database never holds
-- the old and new copies at once. Searches fall back to a full scan for the minute or two
-- until step 3 rebuilds the index.
drop index if exists public.books_embedding_hnsw;
