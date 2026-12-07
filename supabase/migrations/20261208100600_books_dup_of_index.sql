-- Deleting a book checks books.dup_of for rows pointing at it; without an index that is a full
-- scan of books per deleted row. Small: only duplicate records have dup_of set.
create index if not exists books_dup_of on public.books (dup_of) where dup_of is not null;
