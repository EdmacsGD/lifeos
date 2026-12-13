-- pgTAP tests for email reminders.
-- Run with the Supabase CLI:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

-- Vault holds the token on Supabase. Outside Supabase, stand in a tiny copy.
do $$
begin
  if to_regclass('vault.decrypted_secrets') is null then
    create schema if not exists vault;
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
  end if;
end $$;
insert into vault.decrypted_secrets (name, decrypted_secret) values ('lifeos_reminder_token', 'test-token');

insert into auth.users (id, email, raw_user_meta_data) values
  ('a1111111-1111-1111-1111-111111111111', 'ola@example.com', '{"display_name":"Ola"}'),
  ('b2222222-2222-2222-2222-222222222222', 'kari@example.com', '{"display_name":"Kari"}');

-- Ola: reminders on, 1 hour before, Oslo. Kari: reminders off.
update public.user_settings set reminder_emails = true, reminder_minutes = 60, time_zone = 'Europe/Oslo'
  where user_id = 'a1111111-1111-1111-1111-111111111111';
update public.user_settings set time_zone = 'Europe/Oslo'
  where user_id = 'b2222222-2222-2222-2222-222222222222';

-- Monday 14 Dec 2026. Oslo is UTC+1.
insert into public.tasks (id, user_id, title, due_date, due_time) values
  ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'Dentist', '2026-12-14', '15:00'),
  ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'Already done', '2026-12-14', '15:00'),
  ('11111111-0000-0000-0000-000000000003', 'b2222222-2222-2222-2222-222222222222', 'Kari task', '2026-12-14', '15:00'),
  ('11111111-0000-0000-0000-000000000004', 'a1111111-1111-1111-1111-111111111111', 'Buy milk', '2026-12-14', null),
  ('11111111-0000-0000-0000-000000000005', 'a1111111-1111-1111-1111-111111111111', 'Homework', '2026-12-14', null);
update public.tasks set completed_at = now() where id = '11111111-0000-0000-0000-000000000002';

insert into public.events (id, user_id, title, starts_at, ends_at, recurrence) values
  ('22222222-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'Football practice',
   '2026-11-23 17:00Z', '2026-11-23 18:30Z', 'weekly'),
  ('22222222-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'Band',
   '2026-12-14 21:00Z', '2026-12-14 22:00Z', 'none');

create temp table got as
  select * from public.claim_due_reminders('test-token', '2026-12-14 07:00Z') limit 0;

-- 1-3: access
select throws_ok($$ select public.claim_due_reminders('wrong', '2026-12-14 13:05Z') $$, '28000', null, 'wrong token is refused');
select ok(not has_function_privilege('authenticated', 'public.claim_due_reminders(text, timestamptz)', 'execute'), 'signed-in users cannot claim reminders');
select ok(not has_function_privilege('anon', 'public.release_reminders(text, uuid, text[])', 'execute'), 'anonymous users cannot release reminders');

-- 4-5: morning email (Oslo 07:30 and 08:30)
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 06:30Z')), 0, 'no morning email before 08:00');
insert into got select * from public.claim_due_reminders('test-token', '2026-12-14 07:30Z');
select is((select jsonb_array_length(items) from got where kind = 'morning'), 2, 'morning email lists the two tasks with no time');
-- 6
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 08:00Z')), 0, 'morning email is sent once');

-- 7-10: timed task at 15:00 Oslo (14:00Z), 60 min before
delete from got;
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 12:59Z')), 0, 'nothing 61 minutes before');
insert into got select * from public.claim_due_reminders('test-token', '2026-12-14 13:05Z');
select is((select count(*)::int from got where kind = 'task'), 1, 'one task reminder: done tasks and users with reminders off are skipped');
select is((select title from got where kind = 'task'), 'Dentist', 'it is the open task');
select is((select email from got where kind = 'task'), 'ola@example.com', 'it goes to the owner');
-- 11
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 13:10Z')), 0, 'a reminder is sent once');

-- 12: moving the task to a new time gives a new reminder
update public.tasks set due_time = '15:30' where id = '11111111-0000-0000-0000-000000000001';
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 13:35Z') where kind = 'task'), 1, 'a moved task is reminded again');

-- 13: nothing after the start
update public.tasks set due_time = '13:00' where id = '11111111-0000-0000-0000-000000000001';
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 13:40Z') where kind = 'task'), 0, 'no reminder once the time has passed');

-- 14-15: weekly event, first on Mon 23 Nov at 18:00 Oslo; today's occurrence is 17:00Z
delete from got;
insert into got select * from public.claim_due_reminders('test-token', '2026-12-14 16:10Z');
select is((select count(*)::int from got where kind = 'event' and title = 'Football practice'), 1, 'weekly event is reminded on its day');
select is((select due_at from got where title = 'Football practice'), '2026-12-14 17:00Z'::timestamptz, 'at the same local time as the first one');

-- 16: one-off event at 22:00 Oslo, 2 hours before
update public.user_settings set reminder_minutes = 120 where user_id = 'a1111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 19:05Z') where title = 'Band'), 1, 'one-off event, 2 hours before');

-- 17-18: release lets the sender try again
select lives_ok($$ select public.release_reminders('test-token', 'a1111111-1111-1111-1111-111111111111', array['event:22222222-0000-0000-0000-000000000002:2026-12-14T21:00Z']) $$, 'release works');
select is((select count(*)::int from public.claim_due_reminders('test-token', '2026-12-14 19:10Z') where title = 'Band'), 1, 'a released reminder is claimed again');

-- 19-22: recurrence rules match src/lib/recurrence.ts
select ok(private.recurs_on('monthly', '2026-01-31', null, '2026-02-28'), 'monthly on the 31st falls on 28 Feb');
select ok(not private.recurs_on('monthly', '2026-01-31', null, '2026-03-28'), 'and back on the 31st in March');
select ok(not private.recurs_on('weekdays', '2026-12-14', null, '2026-12-19'), 'weekdays skip Saturday');
select ok(not private.recurs_on('daily', '2026-12-14', '2026-12-15', '2026-12-16'), 'repeat-until is respected');

-- 23-24: constraints
update public.tasks set due_date = null where id = '11111111-0000-0000-0000-000000000001';
select is((select due_time from public.tasks where id = '11111111-0000-0000-0000-000000000001'), null, 'removing the date also removes the time');
select throws_ok($$ update public.user_settings set reminder_minutes = 45 where user_id = 'a1111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'only 30, 60 or 120 minutes');

select * from finish();
rollback;
