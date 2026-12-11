-- pgTAP tests for the LIFEOS schema.
-- Run with the Supabase CLI:  supabase test db
-- Everything runs inside a transaction that is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;

select plan(36);

-- ---------------------------------------------------------------------------
-- Fixtures: two users. Inserting into auth.users fires the sign-up trigger.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"display_name":"Alice"}'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{}');

-- 1-3: sign-up trigger
select is(
  (select display_name from public.user_settings where user_id = '11111111-1111-1111-1111-111111111111'),
  'Alice', 'sign-up stores display_name from metadata');
select is(
  (select display_name from public.user_settings where user_id = '22222222-2222-2222-2222-222222222222'),
  'bob', 'display_name falls back to the email prefix');
select is(
  (select count(*)::int from public.expense_categories where user_id = '11111111-1111-1111-1111-111111111111'),
  14, 'sign-up seeds 14 default expense categories');

-- 4-6: privileges
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table has RLS enabled');
select is(
  (select count(*)::int from pg_tables
    where schemaname = 'public'
      and tablename not like 'shared\_%'  -- shared tables are narrower on purpose (see shared.test.sql)
      and not has_table_privilege('authenticated', format('%I.%I', schemaname, tablename), 'select,insert,update,delete')),
  0, 'authenticated has full privileges on every personal table');
select is(
  (select count(*)::int from pg_tables
    where schemaname = 'public'
      and has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'select')),
  0, 'anon cannot read any public table');

-- 7: anon is blocked outright
set local role anon;
select throws_ok('select * from public.tasks', '42501', null, 'anon gets permission denied on tasks');
reset role;

-- ---------------------------------------------------------------------------
-- Alice creates data
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into public.task_lists (id, name) values ('a0000000-0000-0000-0000-000000000001', 'School');
insert into public.tasks (id, title, list_id, due_date) values
  ('a0000000-0000-0000-0000-000000000002', 'Math homework', 'a0000000-0000-0000-0000-000000000001', '2026-12-11'),
  ('a0000000-0000-0000-0000-000000000003', 'Save 50% of allowance', null, null);
insert into public.tasks (title, parent_id) values ('Exercise 4b', 'a0000000-0000-0000-0000-000000000002');
insert into public.notes (id, title, content_text) values
  ('a0000000-0000-0000-0000-000000000004', 'Physics formulas', 'F = m * a');

-- 8: user_id defaults to the caller
select is(
  (select user_id from public.tasks where id = 'a0000000-0000-0000-0000-000000000002'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'user_id defaults to auth.uid()');

-- 9: inserting a row for somebody else is rejected by RLS
select throws_ok(
  $$insert into public.tasks (title, user_id) values ('spoof', '22222222-2222-2222-2222-222222222222')$$,
  '42501', null, 'cannot insert a row owned by another user');

-- 10: moving a row to another owner is rejected by RLS
select throws_ok(
  $$update public.tasks set user_id = '22222222-2222-2222-2222-222222222222' where id = 'a0000000-0000-0000-0000-000000000003'$$,
  '42501', null, 'cannot hand a row to another user');

-- 11-12: search finds Alice's rows and treats % literally
select is(
  (select count(*)::int from public.search_everything('math') where kind = 'task'),
  1, 'search finds the task by title');
select is(
  (select title from public.search_everything('50%') where kind = 'task'),
  'Save 50% of allowance', 'search escapes the % wildcard');

-- 13: an underscore is not a wildcard
select is(
  (select count(*)::int from public.search_everything('_')),
  0, 'search escapes the _ wildcard');

-- 14: notes are searchable by body text
select is(
  (select title from public.search_everything('m * a') where kind = 'note'),
  'Physics formulas', 'search matches note body text');

-- 15-17: numeric goal progress is kept in sync by the trigger
insert into public.goals (id, title, progress_type, start_value, target_value, unit)
values ('a0000000-0000-0000-0000-000000000005', 'Read 10 books', 'numeric', 0, 10, 'books');
insert into public.goal_entries (id, goal_id, delta) values
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000005', 3),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000005', 2);
select is(
  (select current_value from public.goals where id = 'a0000000-0000-0000-0000-000000000005'),
  5.00::numeric, 'goal entries add to current_value');
delete from public.goal_entries where id = 'a0000000-0000-0000-0000-000000000007';
select is(
  (select current_value from public.goals where id = 'a0000000-0000-0000-0000-000000000005'),
  3.00::numeric, 'deleting an entry subtracts it again');
select throws_ok(
  $$insert into public.goals (title, progress_type) values ('No target', 'numeric')$$,
  '23514', null, 'numeric goals require a target value');

-- 18-20: habit logs upsert on (habit_id, log_date)
insert into public.habits (id, name, target_per_day) values ('a0000000-0000-0000-0000-000000000008', 'Water', 8);
insert into public.habit_logs (habit_id, log_date, count) values ('a0000000-0000-0000-0000-000000000008', '2026-12-01', 1);
insert into public.habit_logs (habit_id, log_date, count) values ('a0000000-0000-0000-0000-000000000008', '2026-12-01', 2)
  on conflict (habit_id, log_date) do update set count = excluded.count;
select is(
  (select count from public.habit_logs where habit_id = 'a0000000-0000-0000-0000-000000000008' and log_date = '2026-12-01'),
  2::smallint, 'habit log upsert updates the count');
select throws_ok(
  $$insert into public.habit_logs (habit_id, log_date, count) values ('a0000000-0000-0000-0000-000000000008', '2026-12-02', 0)$$,
  '23514', null, 'a habit log needs a count of at least 1');
select throws_ok(
  $$update public.habits set schedule_days = '{1,9}' where id = 'a0000000-0000-0000-0000-000000000008'$$,
  '23514', null, 'schedule_days only accepts 0-6');

-- 21: focus logging is idempotent by id
insert into public.focus_sessions (id, started_at, ended_at, duration_seconds)
values ('a0000000-0000-0000-0000-000000000009', '2026-12-01 10:00Z', '2026-12-01 10:25Z', 1500);
select throws_ok(
  $$insert into public.focus_sessions (id, started_at, ended_at, duration_seconds)
    values ('a0000000-0000-0000-0000-000000000009', '2026-12-01 10:00Z', '2026-12-01 10:25Z', 1500)$$,
  '23505', null, 'logging the same focus run twice fails on the primary key');

-- 22: AI messages can be stored (identity column works for authenticated)
insert into public.ai_conversations (id, title) values ('a0000000-0000-0000-0000-00000000000a', 'Plan my week');
insert into public.ai_messages (conversation_id, id, role, message)
values ('a0000000-0000-0000-0000-00000000000a', 'msg-1', 'user', '{"id":"msg-1","role":"user","parts":[]}');
select is(
  (select count(*)::int from public.ai_messages where conversation_id = 'a0000000-0000-0000-0000-00000000000a'),
  1, 'assistant messages can be saved');

-- 23-25: daily AI quota
select is(public.consume_ai_request(2), 1, 'first request leaves 1');
select is(public.consume_ai_request(2), 0, 'second request leaves 0');
select is(public.consume_ai_request(2), -1, 'third request is over the limit');

-- 26: the private schema is unreachable
select throws_ok('select * from private.ai_usage', '42501', null, 'private schema is not accessible');

-- 27: updated_at trigger fires for the authenticated role
reset role;
update public.tasks set updated_at = '2020-01-01' where id = 'a0000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
update public.tasks set title = 'Save half of my allowance' where id = 'a0000000-0000-0000-0000-000000000003';
select ok(
  (select updated_at > '2020-01-02' from public.tasks where id = 'a0000000-0000-0000-0000-000000000003'),
  'updated_at is refreshed on update');

-- ---------------------------------------------------------------------------
-- Bob tries to reach Alice's data
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

-- 28-31
select is((select count(*)::int from public.tasks), 0, 'Bob sees none of Alice''s tasks');
with u as (update public.tasks set title = 'hacked' where id = 'a0000000-0000-0000-0000-000000000002' returning 1)
select is((select count(*)::int from u), 0, 'Bob cannot update Alice''s task');
with d as (delete from public.notes where id = 'a0000000-0000-0000-0000-000000000004' returning 1)
select is((select count(*)::int from d), 0, 'Bob cannot delete Alice''s note');
select is((select count(*)::int from public.search_everything('math')), 0, 'search never returns other users'' rows');

-- 32: composite foreign keys block cross-user references
select throws_ok(
  $$insert into public.tasks (title, list_id) values ('sneaky', 'a0000000-0000-0000-0000-000000000001')$$,
  '23503', null, 'Bob cannot put a task into Alice''s list');

-- 33: account setup for users created before the migration
reset role;
delete from public.user_settings where user_id = '22222222-2222-2222-2222-222222222222';
delete from public.expense_categories where user_id = '22222222-2222-2222-2222-222222222222';
set local role authenticated;
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select public.ensure_user_setup();
select is(
  (select count(*)::int from public.expense_categories) + (select count(*)::int from public.user_settings),
  15, 'ensure_user_setup recreates settings and categories');

-- 34-36: account deletion removes the user and all of their rows
insert into public.notes (title) values ('Bob''s diary');
select public.delete_my_account();
reset role;
select is(
  (select count(*)::int from auth.users where id = '22222222-2222-2222-2222-222222222222'),
  0, 'delete_my_account removes the auth user');
select is(
  (select count(*)::int from public.notes where user_id = '22222222-2222-2222-2222-222222222222')
  + (select count(*)::int from public.expense_categories where user_id = '22222222-2222-2222-2222-222222222222')
  + (select count(*)::int from public.user_settings where user_id = '22222222-2222-2222-2222-222222222222'),
  0, 'all of the deleted user''s rows are gone');
select is(
  (select count(*)::int from public.tasks where user_id = '11111111-1111-1111-1111-111111111111'),
  3, 'other users are unaffected');

select * from finish();
rollback;
