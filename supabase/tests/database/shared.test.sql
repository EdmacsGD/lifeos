-- pgTAP tests for shared child expenses.
-- Run with the Supabase CLI:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

-- Three users: two parents and an outsider.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', 'mom@example.com', '{"display_name":"Mom"}'),
  ('b2222222-2222-2222-2222-222222222222', 'dad@example.com', '{"display_name":"Dad"}'),
  ('c3333333-3333-3333-3333-333333333333', 'eve@example.com', '{"display_name":"Eve"}');

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- Mom creates a group and invites Dad.
set local role authenticated;
set local request.jwt.claims to '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated","email":"mom@example.com"}';
insert into ids values ('group', public.create_shared_group('Kids'));

-- 1-2
select is((select count(*)::int from public.shared_group_members), 1, 'creator is the only member');
select is((select display_name from public.shared_group_members), 'Mom', 'member name comes from settings');

-- 3-4
select throws_ok(format('select public.invite_to_shared_group(%L, %L)', (select id from ids where name = 'group'), 'MOM@example.com'),
  '22023', null, 'cannot invite yourself (case-insensitive)');
select lives_ok(format('select public.invite_to_shared_group(%L, %L)', (select id from ids where name = 'group'), ' Dad@Example.com '),
  'invite by email');
-- 5
select is((select email from public.shared_group_invites), 'dad@example.com', 'invite email is normalized');

-- Eve: sees nothing, cannot accept, cannot invite, cannot write.
set local request.jwt.claims to '{"sub":"c3333333-3333-3333-3333-333333333333","role":"authenticated","email":"eve@example.com"}';
-- 6-9
select is((select count(*)::int from public.shared_groups), 0, 'outsider sees no groups');
select is((select count(*)::int from public.shared_group_invites), 0, 'outsider sees no invites');
select throws_ok(format('select public.accept_shared_group_invite(%L)', (select id from public.shared_group_invites limit 1)),
  'P0002', null, 'outsider cannot accept an invite meant for someone else');
select throws_ok(format('select public.invite_to_shared_group(%L, %L)', (select id from ids where name = 'group'), 'eve2@example.com'),
  '42501', null, 'outsider cannot invite into the group');

-- Dad: sees his invite and accepts it.
set local request.jwt.claims to '{"sub":"b2222222-2222-2222-2222-222222222222","role":"authenticated","email":"dad@example.com"}';
-- 10-12
select is((select count(*)::int from public.shared_group_invites), 1, 'invited parent sees the invite');
select is(public.accept_shared_group_invite((select id from public.shared_group_invites limit 1)),
  (select id from ids where name = 'group'), 'accepting returns the group');
select is((select count(*)::int from public.shared_group_members), 2, 'both parents are members');

-- 13: no third parent
select throws_ok(format('select public.invite_to_shared_group(%L, %L)', (select id from ids where name = 'group'), 'eve@example.com'),
  '23514', null, 'a full group takes no more invites');

-- Dad logs clothes he paid for.
insert into public.shared_expenses (group_id, paid_by, amount, category, description)
values ((select id from ids where name = 'group'), 'b2222222-2222-2222-2222-222222222222', 60, 'clothes', 'Winter jacket');

-- 14: cannot record an expense as paid by an outsider
select throws_ok(format(
  'insert into public.shared_expenses (group_id, paid_by, amount) values (%L, %L, 10)',
  (select id from ids where name = 'group'), 'c3333333-3333-3333-3333-333333333333'),
  '42501', null, 'paid_by must be a member');

-- 15: custom split updates both shares
select public.set_shared_group_split((select id from ids where name = 'group'), 'custom', 40);
select results_eq(
  'select share::int from public.shared_group_members order by display_name',
  array[40, 60], 'custom split: Dad 40, Mom 60');

-- Mom: cannot edit Dad's entry, but can see it and add her own.
set local request.jwt.claims to '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated","email":"mom@example.com"}';
-- 16-18
select is((select count(*)::int from public.shared_expenses), 1, 'partner sees the shared expense');
with u as (update public.shared_expenses set amount = 1 returning 1)
select is((select count(*)::int from u), 0, 'cannot change the other parent''s entry');
with d as (delete from public.shared_expenses returning 1)
select is((select count(*)::int from d), 0, 'cannot delete the other parent''s entry');

-- 19: settlement must go between members
select lives_ok(format(
  'insert into public.shared_expenses (group_id, kind, paid_by, paid_to, amount) values (%L, %L, %L, %L, 20)',
  (select id from ids where name = 'group'), 'settlement', 'a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'),
  'settlement between the parents');

-- Eve still sees nothing
set local request.jwt.claims to '{"sub":"c3333333-3333-3333-3333-333333333333","role":"authenticated","email":"eve@example.com"}';
-- 20
select is((select count(*)::int from public.shared_expenses), 0, 'outsider sees no expenses');

-- Leaving: Dad leaves, then Mom leaves and the group is gone.
set local request.jwt.claims to '{"sub":"b2222222-2222-2222-2222-222222222222","role":"authenticated","email":"dad@example.com"}';
select public.leave_shared_group((select id from ids where name = 'group'));
-- 21
select is((select count(*)::int from public.shared_groups), 0, 'a parent who left no longer sees the group');
set local request.jwt.claims to '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated","email":"mom@example.com"}';
select public.leave_shared_group((select id from ids where name = 'group'));
reset role;
-- 22
select is((select count(*)::int from public.shared_groups), 0, 'the last parent leaving deletes the group');

select * from finish();
rollback;
