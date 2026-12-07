-- Edit profile: a short bio, links to the reader's X, Instagram and LinkedIn (for sharing quotes
-- and streaks there later), and profile photos uploaded to a public avatars bucket.
alter table public.profiles
  add column bio text check (char_length(bio) <= 160),
  add column x_handle text check (x_handle ~ '^[A-Za-z0-9_]{1,15}$'),
  add column instagram_handle text check (instagram_handle ~ '^[A-Za-z0-9_.]{1,30}$'),
  add column linkedin_handle text check (linkedin_handle ~ '^[A-Za-z0-9_-]{3,100}$');

grant update (bio, x_handle, instagram_handle, linkedin_handle) on public.profiles to authenticated;

-- New columns go at the end so the view can be replaced in place.
create or replace view public.public_profiles with (security_barrier) as
  select id, username, display_name, avatar_url, streak_days, best_streak, last_log_date, created_at,
         bio, x_handle, instagram_handle, linkedin_handle
  from public.profiles where username is not null;

-- Profile photos: public to read (they show everywhere), each user writes only their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "avatars bucket: owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars bucket: owner update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars bucket: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Who follows a reader, or whom they follow, newest first, with whether I follow each of them.
create or replace function public.follow_list(p_user uuid, p_kind text)
returns table (id uuid, username text, display_name text, avatar_url text, followed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url, f.created_at
  from public.follows f
  join public.public_profiles p
    on p.id = case when p_kind = 'followers' then f.follower_id else f.followee_id end
  where auth.uid() is not null
    and (case when p_kind = 'followers' then f.followee_id else f.follower_id end) = p_user
  order by f.created_at desc
  limit 500;
$$;
revoke execute on function public.follow_list(uuid, text) from public, anon;
grant execute on function public.follow_list(uuid, text) to authenticated;
