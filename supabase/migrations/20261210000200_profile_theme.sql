-- Appearance: follow the device (null), or always light or dark. Saved per reader.
alter table public.profiles
  add column if not exists theme text check (theme in ('light', 'dark'));
grant update (theme) on public.profiles to authenticated;
