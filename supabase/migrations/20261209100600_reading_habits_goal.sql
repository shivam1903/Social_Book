-- Asked at sign-up: how you read, how often, and how many books you want to read this year.
alter table public.profiles
  add column if not exists reading_formats text[] not null default '{}',
  add column if not exists reading_frequency text
    check (reading_frequency in ('daily', 'weekly', 'sometimes')),
  add column if not exists yearly_goal int check (yearly_goal between 1 and 1000),
  add column if not exists goal_year int;
grant update (reading_formats, reading_frequency, yearly_goal, goal_year) on public.profiles to authenticated;
