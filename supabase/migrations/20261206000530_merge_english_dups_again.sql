-- Renamed books had their vectors cleared until scripts/embed-local.ts redid them, so the last
-- duplicate pass preferred other rows ("Paulo Coelho (Author)" over the most-read Alchemist).
-- Every book has a vector again: work duplicates out once more.
select public.recompute_book_dups();
