-- =============================================================================
-- Email reminders
--
-- * Tasks get an optional time of day (due_time), read in the user's time zone.
-- * user_settings gets an on/off switch and how long before (30, 60 or 120 min).
-- * claim_due_reminders() is called every few minutes by the send-reminders Edge
--   Function (scheduled with pg_cron). It returns what is due now and records each
--   item in private.reminder_log in the same statement, so a reminder is sent once
--   even when two runs overlap.
--
-- Scheduling (pg_cron, pg_net, the Vault token) is project specific and lives in
-- docs/SETUP.md, not here.
-- =============================================================================

alter table public.tasks
  add column due_time time,
  add constraint tasks_due_time_needs_date check (due_time is null or due_date is not null);

-- Clearing a task's date also clears its time, so the check above never blocks
-- an ordinary "remove date" edit.
create function private.tasks_clear_time_without_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.due_date is null then
    new.due_time := null;
  end if;
  return new;
end;
$$;
create trigger tasks_clear_time_without_date
  before insert or update of due_date, due_time on public.tasks
  for each row execute function private.tasks_clear_time_without_date();

alter table public.user_settings
  add column reminder_emails boolean not null default false,
  add column reminder_minutes smallint not null default 60
    check (reminder_minutes in (30, 60, 120));

-- One row per reminder already sent. `ref` names the item and the moment it was due,
-- so moving a task to a new time gives it a fresh reminder.
create table private.reminder_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  ref text not null check (char_length(ref) <= 200),
  sent_at timestamptz not null default now(),
  primary key (user_id, ref)
);
create index reminder_log_sent_idx on private.reminder_log (sent_at);
-- private is not exposed through the API; RLS with no policies is a second lock.
alter table private.reminder_log enable row level security;

-- The token pg_cron sends with each call. It lives in Vault (see docs/SETUP.md).
-- plpgsql so the function can be created where Vault is not installed (tests).
create function private.reminder_token_ok(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_expected text;
begin
  select s.decrypted_secret into v_expected
  from vault.decrypted_secrets s
  where s.name = 'lifeos_reminder_token';
  return v_expected is not null and p_token is not null and p_token = v_expected;
end;
$$;
revoke all on function private.reminder_token_ok(text) from public, anon, authenticated;

-- Is `p_day` a day on which an event that starts on `p_first` (local date) recurs?
-- Mirrors src/lib/recurrence.ts: months and years clamp to the last day of a
-- shorter month (31 Jan -> 28 Feb), like date-fns addMonths/addYears.
create function private.recurs_on(p_rule text, p_first date, p_until date, p_day date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_day >= p_first
    and (p_until is null or p_day <= p_until)
    and case p_rule
      when 'none' then p_day = p_first
      when 'daily' then true
      when 'weekdays' then extract(isodow from p_day) < 6
      when 'weekly' then (p_day - p_first) % 7 = 0
      when 'monthly' then (p_first + make_interval(months =>
          ((extract(year from p_day) - extract(year from p_first)) * 12
            + extract(month from p_day) - extract(month from p_first))::int))::date = p_day
      when 'yearly' then (p_first + make_interval(years =>
          (extract(year from p_day) - extract(year from p_first))::int))::date = p_day
      else false
    end;
$$;
revoke all on function private.recurs_on(text, date, date, date) from public, anon, authenticated;

-- Returns every reminder that is due at p_now and marks it as sent.
-- kind: 'task' | 'event' | 'morning' (tasks due today with no time, sent from 08:00).
create function public.claim_due_reminders(p_token text, p_now timestamptz default now())
returns table (
  user_id uuid,
  email text,
  time_zone text,
  kind text,
  ref text,
  title text,
  due_at timestamptz,
  items jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.reminder_token_ok(p_token) then
    raise exception 'invalid reminder token' using errcode = '28000';
  end if;

  delete from private.reminder_log l where l.sent_at < p_now - interval '14 days';

  return query
  with recipients as (
    select s.user_id, u.email::text as email, s.time_zone as tz, s.reminder_minutes,
           (p_now at time zone s.time_zone) as local_now
    from public.user_settings s
    join auth.users u on u.id = s.user_id
    where s.reminder_emails
      and u.email is not null
      and u.deleted_at is null
      and s.time_zone in (select z.name from pg_catalog.pg_timezone_names z)
  ),
  timed_tasks as (
    select r.user_id, r.email, r.tz, r.reminder_minutes, 'task'::text as kind,
           format('task:%s:%sT%s', t.id, t.due_date, to_char(t.due_time, 'HH24:MI')) as ref,
           t.title,
           ((t.due_date + t.due_time) at time zone r.tz) as due_at
    from recipients r
    join public.tasks t on t.user_id = r.user_id
    where t.completed_at is null
      and t.due_time is not null
      and t.due_date between r.local_now::date - 1 and r.local_now::date + 1
  ),
  event_rows as (
    select r.user_id, r.email, r.tz, r.reminder_minutes, r.local_now,
           e.id, e.title, e.starts_at, e.recurrence, e.recurrence_until,
           (e.starts_at at time zone r.tz) as first_local
    from recipients r
    join public.events e on e.user_id = r.user_id
    where not e.all_day
      and e.starts_at < p_now + interval '1 day'
      and (e.recurrence <> 'none' or e.starts_at > p_now - interval '1 day')
  ),
  event_occurrences as (
    -- Non-recurring: the event itself. Recurring: its occurrence today or
    -- tomorrow (local), keeping the same wall-clock time across DST changes.
    select ev.user_id, ev.email, ev.tz, ev.reminder_minutes, 'event'::text as kind,
           format('event:%s:%s', ev.id, to_char(o.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"')) as ref,
           ev.title, o.at as due_at
    from event_rows ev
    cross join lateral (
      select ev.starts_at as at where ev.recurrence = 'none'
      union all
      select ((d.day + ev.first_local::time) at time zone ev.tz)
      from (values (ev.local_now::date), (ev.local_now::date + 1)) d(day)
      where ev.recurrence <> 'none'
        and private.recurs_on(ev.recurrence, ev.first_local::date, ev.recurrence_until, d.day)
    ) o
  ),
  timed as (
    select * from timed_tasks
    union all
    select * from event_occurrences
  ),
  due_now as (
    select tm.user_id, tm.email, tm.tz, tm.kind, tm.ref, tm.title, tm.due_at, null::jsonb as items
    from timed tm
    where p_now >= tm.due_at - make_interval(mins => tm.reminder_minutes)
      and p_now < tm.due_at
  ),
  morning as (
    select r.user_id, r.email, r.tz, 'morning'::text as kind,
           format('morning:%s', r.local_now::date) as ref,
           null::text as title,
           ((r.local_now::date + time '08:00') at time zone r.tz) as due_at,
           to_jsonb((array_agg(t.title order by t.priority desc, t.created_at))[1:30]) as items
    from recipients r
    join public.tasks t on t.user_id = r.user_id
    where t.completed_at is null
      and t.parent_id is null
      and t.due_time is null
      and t.due_date = r.local_now::date
      and r.local_now::time >= time '08:00'
      and r.local_now::time < time '12:00'
    group by r.user_id, r.email, r.tz, r.local_now
  ),
  candidates as (
    select * from (
      select * from due_now
      union all
      select * from morning
    ) c
    where not exists (
      select 1 from private.reminder_log l where l.user_id = c.user_id and l.ref = c.ref
    )
    order by c.due_at
    limit 200
  ),
  claimed as (
    insert into private.reminder_log (user_id, ref, sent_at)
    select c.user_id, c.ref, p_now from candidates c
    on conflict do nothing
    returning user_id, ref
  )
  select c.user_id, c.email, c.tz, c.kind, c.ref, c.title, c.due_at, c.items
  from candidates c
  join claimed cl on cl.user_id = c.user_id and cl.ref = c.ref
  order by c.user_id, c.due_at;
end;
$$;

-- Lets the sender retry later when the mail service had a temporary problem.
create function public.release_reminders(p_token text, p_user uuid, p_refs text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.reminder_token_ok(p_token) then
    raise exception 'invalid reminder token' using errcode = '28000';
  end if;
  delete from private.reminder_log l where l.user_id = p_user and l.ref = any (p_refs);
end;
$$;

-- Only the server (secret key) may call these; never browsers.
revoke all on function public.claim_due_reminders(text, timestamptz) from public, anon, authenticated;
revoke all on function public.release_reminders(text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(text, timestamptz) to service_role;
grant execute on function public.release_reminders(text, uuid, text[]) to service_role;
