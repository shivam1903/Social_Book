-- Database size in MB, for catalogue scripts that must stay inside the free tier's 500 MB.
create or replace function public.database_size_mb()
returns numeric language sql stable security definer set search_path = public as $$
  select round(pg_database_size(current_database()) / 1048576.0, 1)
$$;
revoke all on function public.database_size_mb() from public, anon, authenticated;
grant execute on function public.database_size_mb() to service_role;
