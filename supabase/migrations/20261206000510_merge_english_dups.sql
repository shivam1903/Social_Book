-- After scripts/english-titles.ts renamed ~1,450 works to their English titles, some are now the
-- same book as an existing row ("O Alquimista" -> "The Alchemist"). Work duplicates out again.
select public.recompute_book_dups();
