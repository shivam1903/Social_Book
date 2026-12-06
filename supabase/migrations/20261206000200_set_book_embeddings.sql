-- Bulk-write book vectors computed outside the database (scripts/embed-local.ts).
-- Only the service role may call it.
create or replace function public.set_book_embeddings(p_rows jsonb)
returns int language sql security definer set search_path = public, extensions as $$
  with r as (
    select (e->>'id')::uuid id, (e->>'embedding')::extensions.vector(384) v
    from jsonb_array_elements(p_rows) e
  ), u as (
    update public.books b set embedding = r.v from r where b.id = r.id returning 1
  )
  select count(*)::int from u;
$$;
revoke all on function public.set_book_embeddings(jsonb) from public, anon, authenticated;
grant execute on function public.set_book_embeddings(jsonb) to service_role;
