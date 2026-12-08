-- A batch insert where only some rows name a visibility sends null for the others: treat that
-- as the default instead of failing.
create or replace function public.user_books_visibility_default()
returns trigger language plpgsql as $$
begin
  new.visibility := coalesce(new.visibility, 'followers');
  return new;
end;
$$;
create trigger user_books_visibility_default before insert or update on public.user_books
  for each row execute function public.user_books_visibility_default();
