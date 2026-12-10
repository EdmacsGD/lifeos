-- =============================================================================
-- LIFEOS database schema
-- -----------------------------------------------------------------------------
-- Run once on a Supabase project (Postgres 15 or newer):
--   * Supabase CLI:  supabase db push
--   * or paste this file into Dashboard > SQL Editor and press Run
--
-- Security model
--   * Every user-owned table has user_id (default auth.uid()) and RLS policies
--     that only match (select auth.uid()) = user_id.
--   * Child rows reference parents with composite keys (parent_id, user_id), so
--     a row can never point at another user's data, even through the raw API.
--   * Only the authenticated role gets table privileges. anon gets nothing.
--     (New Supabase projects no longer expose tables automatically, so these
--     grants are required.)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Internal schema for helpers that must not be reachable through the API
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;

-- Shared color palette used by lists, events, habits, subjects, categories, goals
create domain public.color_name as text
  check (value in ('slate','red','orange','amber','lime','green','teal','sky','blue','indigo','violet','pink'));

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Settings (one row per user)
-- -----------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 64),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  week_starts_on smallint not null default 1 check (week_starts_on in (0, 1)),
  accent text not null default 'cobalt'
    check (accent in ('cobalt','jade','coral','saffron','orchid','graphite')),
  monthly_budget numeric(12,2) check (monthly_budget is null or monthly_budget > 0),
  focus_minutes smallint not null default 25 check (focus_minutes between 1 and 180),
  short_break_minutes smallint not null default 5 check (short_break_minutes between 1 and 60),
  long_break_minutes smallint not null default 15 check (long_break_minutes between 1 and 90),
  long_break_every smallint not null default 4 check (long_break_every between 2 and 12),
  auto_start_breaks boolean not null default false,
  auto_start_focus boolean not null default false,
  daily_focus_goal_minutes smallint not null default 120
    check (daily_focus_goal_minutes between 0 and 1440),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Goals (created early: tasks and habits can link to a goal)
-- -----------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default 'personal'
    check (category in ('personal','health','learning','career','finance','creative','other')),
  color public.color_name not null default 'violet',
  progress_type text not null default 'milestones' check (progress_type in ('milestones','numeric')),
  start_value numeric(14,2) not null default 0,
  current_value numeric(14,2) not null default 0,
  target_value numeric(14,2),
  unit text not null default '' check (char_length(unit) <= 20),
  target_date date,
  status text not null default 'active' check (status in ('active','completed','archived')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint goals_numeric_target check (
    progress_type = 'milestones' or (target_value is not null and target_value <> start_value)
  )
);
create index goals_user_status_idx on public.goals (user_id, status);

create table public.goal_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  completed_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade
);
create index goal_milestones_goal_idx on public.goal_milestones (goal_id, position);
create index goal_milestones_user_idx on public.goal_milestones (user_id);

-- Progress log for numeric goals. A trigger applies each delta to goals.current_value.
create table public.goal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  delta numeric(14,2) not null check (delta <> 0),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade
);
create index goal_entries_goal_idx on public.goal_entries (goal_id, created_at);
create index goal_entries_user_idx on public.goal_entries (user_id);

-- -----------------------------------------------------------------------------
-- 3. Tasks
-- -----------------------------------------------------------------------------
create table public.task_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  color public.color_name not null default 'slate',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index task_lists_user_idx on public.task_lists (user_id, position);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list_id uuid,
  parent_id uuid,
  goal_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 500),
  notes text not null default '' check (char_length(notes) <= 10000),
  priority smallint not null default 0 check (priority between 0 and 3),
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (parent_id is null or parent_id <> id),
  foreign key (list_id, user_id) references public.task_lists (id, user_id) on delete set null (list_id),
  foreign key (parent_id, user_id) references public.tasks (id, user_id) on delete cascade,
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id)
);
create index tasks_user_open_idx on public.tasks (user_id, due_date) where completed_at is null;
create index tasks_user_done_idx on public.tasks (user_id, completed_at desc) where completed_at is not null;
create index tasks_list_idx on public.tasks (list_id);
create index tasks_parent_idx on public.tasks (parent_id);
create index tasks_goal_idx on public.tasks (goal_id);

-- -----------------------------------------------------------------------------
-- 4. Calendar
-- -----------------------------------------------------------------------------
-- All-day events store their date at 00:00 UTC and are read back as floating
-- dates, so they never shift when the viewer's time zone changes.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  location text not null default '' check (char_length(location) <= 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  color public.color_name not null default 'blue',
  recurrence text not null default 'none'
    check (recurrence in ('none','daily','weekdays','weekly','monthly','yearly')),
  recurrence_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);
create index events_user_starts_idx on public.events (user_id, starts_at);
create index events_user_recurring_idx on public.events (user_id) where recurrence <> 'none';

-- -----------------------------------------------------------------------------
-- 5. Habits
-- -----------------------------------------------------------------------------
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  icon text not null default 'check' check (char_length(icon) <= 40),
  color public.color_name not null default 'green',
  target_per_day smallint not null default 1 check (target_per_day between 1 and 99),
  unit text not null default '' check (char_length(unit) <= 20),
  -- Days of week the habit is scheduled on. 0 = Sunday ... 6 = Saturday.
  schedule_days smallint[] not null default '{0,1,2,3,4,5,6}'
    check (cardinality(schedule_days) between 1 and 7 and schedule_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  archived_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id)
);
create index habits_user_idx on public.habits (user_id, position);
create index habits_goal_idx on public.habits (goal_id);

create table public.habit_logs (
  habit_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date date not null,
  count smallint not null default 1 check (count between 1 and 999),
  updated_at timestamptz not null default now(),
  primary key (habit_id, log_date),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
create index habit_logs_user_date_idx on public.habit_logs (user_id, log_date);

-- -----------------------------------------------------------------------------
-- 6. Notes
-- -----------------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  content text not null default '' check (char_length(content) <= 500000),
  content_text text not null default '' check (char_length(content_text) <= 200000),
  -- Short excerpt for the notes list, so the list never downloads full note bodies.
  preview text generated always as (left(content_text, 240)) stored,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_user_updated_idx on public.notes (user_id, pinned desc, updated_at desc);
create index notes_tags_idx on public.notes using gin (tags);

-- -----------------------------------------------------------------------------
-- 7. Study planner
-- -----------------------------------------------------------------------------
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  color public.color_name not null default 'indigo',
  weekly_goal_minutes integer not null default 0 check (weekly_goal_minutes between 0 and 10080),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index subjects_user_idx on public.subjects (user_id);

create table public.study_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null default 'assignment'
    check (kind in ('homework','assignment','exam','quiz','project','reading')),
  due_date date,
  due_time time,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  grade text not null default '' check (char_length(grade) <= 20),
  notes text not null default '' check (char_length(notes) <= 5000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index study_items_user_due_idx on public.study_items (user_id, due_date);
create index study_items_subject_idx on public.study_items (subject_id);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  study_item_id uuid,
  title text not null default '' check (char_length(title) <= 200),
  starts_at timestamptz not null,
  duration_minutes smallint not null check (duration_minutes between 5 and 720),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id),
  foreign key (study_item_id, user_id) references public.study_items (id, user_id) on delete set null (study_item_id)
);
create index study_sessions_user_starts_idx on public.study_sessions (user_id, starts_at);
create index study_sessions_subject_idx on public.study_sessions (subject_id);
create index study_sessions_item_idx on public.study_sessions (study_item_id);

-- -----------------------------------------------------------------------------
-- 8. Focus timer log
-- -----------------------------------------------------------------------------
-- The client generates the id when a focus run starts. If two open tabs both try
-- to log the same finished run, the second insert hits the primary key and is ignored.
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid,
  subject_id uuid,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_seconds integer not null check (duration_seconds between 1 and 86400),
  source text not null default 'timer' check (source in ('timer','manual')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  check (ended_at >= started_at),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index focus_sessions_user_started_idx on public.focus_sessions (user_id, started_at desc);
create index focus_sessions_task_idx on public.focus_sessions (task_id);
create index focus_sessions_subject_idx on public.focus_sessions (subject_id);

-- -----------------------------------------------------------------------------
-- 9. Expenses
-- -----------------------------------------------------------------------------
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null default 'expense' check (kind in ('expense','income')),
  icon text not null default 'tag' check (char_length(icon) <= 40),
  color public.color_name not null default 'slate',
  monthly_budget numeric(12,2) check (monthly_budget is null or monthly_budget > 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, kind, name)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid,
  kind text not null check (kind in ('expense','income')),
  amount numeric(12,2) not null check (amount > 0 and amount < 10000000000),
  description text not null default '' check (char_length(description) <= 200),
  occurred_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, user_id) references public.expense_categories (id, user_id)
    on delete set null (category_id)
);
create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc);
create index transactions_category_idx on public.transactions (category_id);

-- -----------------------------------------------------------------------------
-- 10. AI assistant
-- -----------------------------------------------------------------------------
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'New chat' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);

-- message holds the full AI SDK UIMessage. json (not jsonb) keeps key order,
-- which keeps provider prompt caching effective when history is replayed.
create table public.ai_messages (
  conversation_id uuid not null,
  id text not null check (char_length(id) between 1 and 100),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  seq bigint generated always as identity,
  role text not null check (role in ('user','assistant','system')),
  message json not null,
  created_at timestamptz not null default now(),
  primary key (conversation_id, id),
  foreign key (conversation_id, user_id) references public.ai_conversations (id, user_id) on delete cascade
);
create index ai_messages_conversation_seq_idx on public.ai_messages (conversation_id, seq);
create index ai_messages_user_idx on public.ai_messages (user_id);

-- Daily request counter for the assistant. Lives in the private schema, so users
-- cannot reset it through the API. Only consume_ai_request() writes to it.
create table private.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  requests integer not null default 0,
  primary key (user_id, day)
);

-- -----------------------------------------------------------------------------
-- 11. updated_at triggers
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'user_settings','goals','task_lists','tasks','events','habits','habit_logs','notes',
    'subjects','study_items','study_sessions','expense_categories','transactions','ai_conversations'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 12. Row Level Security and privileges
-- -----------------------------------------------------------------------------
-- Same four policies on every table: a signed-in user can read, create, change and
-- delete only rows whose user_id is their own id. "(select auth.uid())" is wrapped
-- in a subquery so Postgres evaluates it once per statement instead of once per row.
do $$
declare
  t text;
begin
  foreach t in array array[
    'user_settings','goals','goal_milestones','goal_entries','task_lists','tasks','events',
    'habits','habit_logs','notes','subjects','study_items','study_sessions','focus_sessions',
    'expense_categories','transactions','ai_conversations','ai_messages'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

grant usage on type public.color_name to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Goal progress trigger
-- -----------------------------------------------------------------------------
create or replace function private.apply_goal_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.goals
       set current_value = current_value + new.delta
     where id = new.goal_id and user_id = new.user_id;
    return new;
  end if;
  update public.goals
     set current_value = current_value - old.delta
   where id = old.goal_id and user_id = old.user_id;
  return old;
end;
$$;

create trigger goal_entries_apply
  after insert or delete on public.goal_entries
  for each row execute function private.apply_goal_entry();

-- -----------------------------------------------------------------------------
-- 14. New user setup
-- -----------------------------------------------------------------------------
create or replace function private.seed_default_categories(p_user_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.expense_categories (user_id, name, kind, icon, color, position) values
    (p_user_id, 'Food and drinks', 'expense', 'utensils', 'orange', 0),
    (p_user_id, 'Groceries', 'expense', 'shopping-basket', 'green', 1),
    (p_user_id, 'Transport', 'expense', 'bus', 'sky', 2),
    (p_user_id, 'Shopping', 'expense', 'shopping-bag', 'pink', 3),
    (p_user_id, 'Entertainment', 'expense', 'gamepad', 'violet', 4),
    (p_user_id, 'Bills', 'expense', 'receipt', 'amber', 5),
    (p_user_id, 'Health', 'expense', 'heart-pulse', 'red', 6),
    (p_user_id, 'Education', 'expense', 'graduation-cap', 'indigo', 7),
    (p_user_id, 'Gifts', 'expense', 'gift', 'teal', 8),
    (p_user_id, 'Other', 'expense', 'tag', 'slate', 9),
    (p_user_id, 'Salary', 'income', 'briefcase', 'green', 0),
    (p_user_id, 'Allowance', 'income', 'wallet', 'blue', 1),
    (p_user_id, 'Gifts', 'income', 'gift', 'pink', 2),
    (p_user_id, 'Other income', 'income', 'coins', 'slate', 3)
  on conflict (user_id, kind, name) do nothing;
$$;

-- Runs inside the sign-up transaction. security definer is needed because the new
-- user has no session yet. It only ever touches rows for new.id.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_settings (user_id, display_name)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 80)
  )
  on conflict (user_id) do nothing;
  perform private.seed_default_categories(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- For accounts that existed before this migration ran. Safe to call repeatedly.
create or replace function public.ensure_user_setup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.user_settings (user_id, display_name)
  select uid, left(split_part(coalesce(u.email, ''), '@', 1), 80)
    from auth.users u where u.id = uid
  on conflict (user_id) do nothing;
  if not exists (select 1 from public.expense_categories c where c.user_id = uid) then
    perform private.seed_default_categories(uid);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 15. Assistant quota
-- -----------------------------------------------------------------------------
-- Returns how many requests are left today after counting this one, or -1 when the
-- daily limit is already used up.
create or replace function public.consume_ai_request(p_daily_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  used integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into private.ai_usage as u (user_id, day, requests)
  values (uid, current_date, 1)
  on conflict (user_id, day) do update set requests = u.requests + 1
  returning u.requests into used;
  if used > greatest(coalesce(p_daily_limit, 0), 0) then
    return -1;
  end if;
  return p_daily_limit - used;
end;
$$;

-- -----------------------------------------------------------------------------
-- 16. Account deletion
-- -----------------------------------------------------------------------------
-- Deletes the caller's auth user. Every table cascades from auth.users, so all data
-- goes with it. Takes no arguments, so it can only ever delete the caller.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- 17. Global search
-- -----------------------------------------------------------------------------
-- One round trip that searches every module. security invoker: RLS still applies,
-- and every branch also filters on user_id so the per-user indexes are used.
create or replace function public.search_everything(q text, per_kind integer default 6)
returns table (
  kind text,
  id uuid,
  title text,
  snippet text,
  ref_date date,
  ref_time timestamptz,
  color text,
  meta jsonb,
  rank integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  term text := left(btrim(coalesce(q, '')), 100);
  esc text;
  pat text;
  prefix text;
  lim integer := least(greatest(coalesce(per_kind, 6), 1), 20);
begin
  if uid is null or term = '' then
    return;
  end if;
  -- Escape LIKE wildcards so "50%" searches for the text "50%".
  esc := replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_');
  pat := '%' || esc || '%';
  prefix := esc || '%';

  return query
  select 'task'::text, t.id, t.title, left(t.notes, 140), t.due_date, null::timestamptz,
         coalesce(l.color::text, 'slate'),
         jsonb_build_object('completed', t.completed_at is not null, 'priority', t.priority,
                            'list', l.name, 'parent_id', t.parent_id),
         (case when t.title ilike prefix then 3 when t.title ilike pat then 2 else 1 end)
    from public.tasks t
    left join public.task_lists l on l.id = t.list_id
   where t.user_id = uid and (t.title ilike pat or t.notes ilike pat)
   order by 9 desc, (t.completed_at is null) desc, t.updated_at desc
   limit lim;

  return query
  select 'note'::text, n.id, coalesce(nullif(n.title, ''), 'Untitled note'),
         left(n.content_text, 140), n.updated_at::date, n.updated_at, 'amber'::text,
         jsonb_build_object('pinned', n.pinned, 'tags', to_jsonb(n.tags)),
         (case when n.title ilike prefix then 3 when n.title ilike pat then 2 else 1 end)
    from public.notes n
   where n.user_id = uid
     and (n.title ilike pat or n.content_text ilike pat or array_to_string(n.tags, ' ') ilike pat)
   order by 9 desc, n.updated_at desc
   limit lim;

  return query
  select 'event'::text, e.id, e.title, nullif(e.location, ''), null::date, e.starts_at,
         e.color::text,
         jsonb_build_object('all_day', e.all_day, 'recurrence', e.recurrence, 'ends_at', e.ends_at),
         (case when e.title ilike prefix then 3 when e.title ilike pat then 2 else 1 end)
    from public.events e
   where e.user_id = uid
     and (e.title ilike pat or e.description ilike pat or e.location ilike pat)
   order by 9 desc, abs(extract(epoch from (e.starts_at - now()))) asc
   limit lim;

  return query
  select 'habit'::text, h.id, h.name, nullif(h.description, ''), null::date, null::timestamptz,
         h.color::text, jsonb_build_object('archived', h.archived_at is not null, 'icon', h.icon),
         (case when h.name ilike prefix then 3 when h.name ilike pat then 2 else 1 end)
    from public.habits h
   where h.user_id = uid and (h.name ilike pat or h.description ilike pat)
   order by 9 desc, (h.archived_at is null) desc, h.position
   limit lim;

  return query
  select 'goal'::text, g.id, g.title, nullif(g.description, ''), g.target_date, null::timestamptz,
         g.color::text, jsonb_build_object('status', g.status, 'progress_type', g.progress_type),
         (case when g.title ilike prefix then 3 when g.title ilike pat then 2 else 1 end)
    from public.goals g
   where g.user_id = uid and (g.title ilike pat or g.description ilike pat)
   order by 9 desc, (g.status = 'active') desc, g.updated_at desc
   limit lim;

  return query
  select 'transaction'::text, x.id, coalesce(nullif(x.description, ''), c.name, 'Transaction'),
         c.name, x.occurred_on, null::timestamptz, coalesce(c.color::text, 'slate'),
         jsonb_build_object('amount', x.amount, 'kind', x.kind, 'icon', c.icon),
         (case when x.description ilike prefix then 3 when x.description ilike pat then 2 else 1 end)
    from public.transactions x
    left join public.expense_categories c on c.id = x.category_id
   where x.user_id = uid and (x.description ilike pat or c.name ilike pat)
   order by 9 desc, x.occurred_on desc
   limit lim;

  return query
  select 'study_item'::text, s.id, s.title, sub.name, s.due_date, null::timestamptz,
         coalesce(sub.color::text, 'indigo'),
         jsonb_build_object('kind', s.kind, 'status', s.status),
         (case when s.title ilike prefix then 3 when s.title ilike pat then 2 else 1 end)
    from public.study_items s
    left join public.subjects sub on sub.id = s.subject_id
   where s.user_id = uid and (s.title ilike pat or s.notes ilike pat or sub.name ilike pat)
   order by 9 desc, (s.status <> 'done') desc, s.due_date asc nulls last
   limit lim;

  return query
  select 'subject'::text, sub.id, sub.name, null::text, null::date, null::timestamptz,
         sub.color::text, jsonb_build_object('archived', sub.archived_at is not null),
         (case when sub.name ilike prefix then 3 else 2 end)
    from public.subjects sub
   where sub.user_id = uid and sub.name ilike pat
   order by 9 desc, sub.name
   limit lim;

  return query
  select 'task_list'::text, l.id, l.name, null::text, null::date, null::timestamptz,
         l.color::text, '{}'::jsonb,
         (case when l.name ilike prefix then 3 else 2 end)
    from public.task_lists l
   where l.user_id = uid and l.name ilike pat
   order by 9 desc, l.position
   limit lim;
end;
$$;

-- -----------------------------------------------------------------------------
-- 18. Function privileges
-- -----------------------------------------------------------------------------
-- Postgres grants EXECUTE to PUBLIC by default. Lock every function down, then
-- open exactly the API functions to signed-in users.
revoke all on all functions in schema private from public, anon, authenticated;

revoke all on function public.ensure_user_setup() from public, anon;
revoke all on function public.consume_ai_request(integer) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.search_everything(text, integer) from public, anon;

grant execute on function public.ensure_user_setup() to authenticated;
grant execute on function public.consume_ai_request(integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.search_everything(text, integer) to authenticated;
