-- Undo 20261213100000_onboarding_funnel.sql (run by hand, then record it in a new migration).
begin;
drop function if exists public.signup_funnel(timestamptz);
drop trigger if exists posts_first_post on public.posts;
drop trigger if exists reading_logs_first_log on public.reading_logs;
drop function if exists public.stamp_first_activity();
drop trigger if exists profiles_onboarding_progress on public.profiles;
drop function if exists public.profiles_onboarding_progress();
alter table public.profiles
  drop column if exists onboarding_step,
  drop column if exists onboarding_skipped_from,
  drop column if exists onboarded_at,
  drop column if exists first_log_at,
  drop column if exists first_post_at;
commit;
