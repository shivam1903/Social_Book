-- New followers show in the bell. A follow is unread until the reader opens Notifications,
-- which stamps follows_seen_at. Null means never opened: every follow so far is new.
alter table public.profiles add column follows_seen_at timestamptz;
grant update (follows_seen_at) on public.profiles to authenticated;
