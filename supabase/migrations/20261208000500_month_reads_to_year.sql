-- Reads dated by month become reads dated by their year, to match the new "A year" picker:
-- the whole year, ending today for the current year.
update public.user_books
   set read_precision = 'year',
       started_at = make_timestamptz(extract(year from finished_at)::int, 1, 1, 12, 0, 0, 'UTC'),
       finished_at = least(make_timestamptz(extract(year from finished_at)::int, 12, 31, 12, 0, 0, 'UTC'), now())
 where read_precision = 'month' and finished_at is not null;
