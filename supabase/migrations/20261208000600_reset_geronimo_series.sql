-- The Geronimo Stilton list was saved with guessed volumes (some in Italian or Spanish) before
-- series-books stopped guessing for series that publish several books a year: look it up again.
delete from public.series_cache where key like '%geronimo%' or name ilike '%geronimo%';
