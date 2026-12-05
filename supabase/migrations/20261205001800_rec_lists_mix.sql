-- Lists built from several genres and moods at once (plus optional words): kind 'mix'.
-- request keeps what was picked so recent lists can be reopened.
alter table public.rec_lists drop constraint rec_lists_kind_check;
alter table public.rec_lists add constraint rec_lists_kind_check check (kind in ('genre', 'mood', 'ask', 'mix'));
alter table public.rec_lists add column request jsonb;
