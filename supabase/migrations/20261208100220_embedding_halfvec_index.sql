-- Step 3 of 3: the HNSW index again, on half-precision vectors.
set maintenance_work_mem = '64MB';
create index if not exists books_embedding_hnsw on public.books
  using hnsw (embedding extensions.halfvec_cosine_ops);
analyze public.books;
