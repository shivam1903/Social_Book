-- Past reads can be dated by year ("I read it in 2019"), which readers remember better than a
-- month. Stored like a month: the first day of the year to the last (or today, this year).
alter table public.user_books drop constraint user_books_read_precision_check;
alter table public.user_books add constraint user_books_read_precision_check
  check (read_precision in ('day', 'month', 'year', 'range', 'unknown'));
