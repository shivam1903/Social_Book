-- New shelf books are visible to everyone unless the reader picks otherwise, so strangers can
-- find readers through their shelves. Existing rows keep the visibility they already have.
alter table public.user_books alter column visibility set default 'public';

create or replace function public.user_books_visibility_default()
returns trigger language plpgsql as $$
begin
  new.visibility := coalesce(new.visibility, 'public');
  return new;
end;
$$;
