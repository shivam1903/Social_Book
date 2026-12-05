-- New Supabase projects no longer auto-grant table access to API roles,
-- so every table needs explicit grants (RLS still decides which rows).
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant update (username, display_name, avatar_url, genres, moods, onboarded, time_zone)
  on public.profiles to authenticated;
grant execute on function public.username_available(text) to authenticated;
