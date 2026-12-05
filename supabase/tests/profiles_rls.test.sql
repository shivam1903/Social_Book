-- Run with: npx supabase test db --linked  (pgTAP)
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select is(
  (select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a1')::int,
  0, 'user B cannot read user A''s profile');

update public.profiles set display_name = 'hacked' where id = '00000000-0000-0000-0000-0000000000a1';
reset role;
select isnt(
  (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'hacked', 'user B cannot edit user A''s profile');

set local role authenticated;
select is(
  (select count(*) from public.profiles)::int, 1, 'user B sees only their own row');

select * from finish();
rollback;
