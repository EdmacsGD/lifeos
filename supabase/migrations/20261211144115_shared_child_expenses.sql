-- =============================================================================
-- Shared child expenses
-- -----------------------------------------------------------------------------
-- Two parents share one group. Each records what they spent on the children,
-- the app shows who has paid more than their share, and settlements (one parent
-- paying the other back) bring the balance to zero.
--
-- Security model
--   * Only members of a group can see or change anything in it.
--   * Creating a group, inviting, joining, leaving and changing the split go
--     through functions that check the caller, so nobody can add themselves to
--     someone else's group or invite more than one partner.
--   * A member can only edit or delete the entries they created.
-- =============================================================================

create table public.shared_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Children' check (char_length(btrim(name)) between 1 and 60),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  -- equal: 50/50. custom: each member's share column. none: totals only, no balance.
  split_mode text not null default 'equal' check (split_mode in ('equal', 'custom', 'none')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shared_group_members (
  group_id uuid not null references public.shared_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  -- Percent of the costs this member should carry when split_mode = 'custom'.
  share smallint not null default 50 check (share between 0 and 100),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index shared_group_members_user_idx on public.shared_group_members (user_id);

create table public.shared_group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.shared_groups (id) on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%' and char_length(email) <= 254),
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, email)
);
create index shared_group_invites_email_idx on public.shared_group_invites (email);

create table public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.shared_groups (id) on delete cascade,
  -- expense: something bought for the children. settlement: paid_by paid paid_to back.
  kind text not null default 'expense' check (kind in ('expense', 'settlement')),
  paid_by uuid not null references auth.users (id) on delete cascade,
  paid_to uuid references auth.users (id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0 and amount < 10000000000),
  category text not null default 'other'
    check (category in ('clothes','food','school','activities','health','toys','pocket_money','transport','other')),
  description text not null default '' check (char_length(description) <= 200),
  occurred_on date not null default current_date,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'settlement') = (paid_to is not null)),
  check (paid_to is null or paid_to <> paid_by)
);
create index shared_expenses_group_date_idx on public.shared_expenses (group_id, occurred_on desc);
create index shared_expenses_paid_by_idx on public.shared_expenses (paid_by);
create index shared_expenses_paid_to_idx on public.shared_expenses (paid_to);
create index shared_expenses_created_by_idx on public.shared_expenses (created_by);

create trigger shared_groups_set_updated_at before update on public.shared_groups
  for each row execute function private.set_updated_at();
create trigger shared_expenses_set_updated_at before update on public.shared_expenses
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Membership helpers (security definer so policies can use them without
-- recursing into the members table's own policy)
-- -----------------------------------------------------------------------------
create or replace function private.is_group_member(p_group uuid, p_user uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shared_group_members m
     where m.group_id = p_group
       and m.user_id = coalesce(p_user, (select auth.uid()))
  );
$$;

create or replace function private.my_email()
returns text
language sql
stable
set search_path = ''
as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', ''));
$$;

-- Policies run as the signed-in user, so they need these two helpers and nothing
-- else from the private schema. The schema is not exposed through the API.
grant usage on schema private to authenticated;
revoke all on function private.is_group_member(uuid, uuid) from public, anon;
revoke all on function private.my_email() from public, anon;
grant execute on function private.is_group_member(uuid, uuid) to authenticated;
grant execute on function private.my_email() to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.shared_groups enable row level security;
alter table public.shared_group_members enable row level security;
alter table public.shared_group_invites enable row level security;
alter table public.shared_expenses enable row level security;

revoke all on public.shared_groups, public.shared_group_members, public.shared_group_invites, public.shared_expenses from anon;
revoke all on public.shared_groups, public.shared_group_members, public.shared_group_invites, public.shared_expenses from authenticated;
grant select on public.shared_groups, public.shared_group_members, public.shared_group_invites to authenticated;
grant update (name) on public.shared_groups to authenticated;
grant delete on public.shared_group_invites to authenticated;
grant select, insert, update, delete on public.shared_expenses to authenticated;

create policy shared_groups_select_member on public.shared_groups for select to authenticated
  using (private.is_group_member(id));
create policy shared_groups_update_member on public.shared_groups for update to authenticated
  using (private.is_group_member(id)) with check (private.is_group_member(id));

create policy shared_group_members_select_member on public.shared_group_members for select to authenticated
  using (private.is_group_member(group_id));

-- Members see the group's open invites; the invited person sees invites sent to their email.
create policy shared_group_invites_select on public.shared_group_invites for select to authenticated
  using (private.is_group_member(group_id) or email = (select private.my_email()));
create policy shared_group_invites_delete on public.shared_group_invites for delete to authenticated
  using (private.is_group_member(group_id) or email = (select private.my_email()));

create policy shared_expenses_select_member on public.shared_expenses for select to authenticated
  using (private.is_group_member(group_id));
create policy shared_expenses_insert_member on public.shared_expenses for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_group_member(group_id)
    and private.is_group_member(group_id, paid_by)
    and (paid_to is null or private.is_group_member(group_id, paid_to))
  );
create policy shared_expenses_update_own on public.shared_expenses for update to authenticated
  using (created_by = (select auth.uid()) and private.is_group_member(group_id))
  with check (
    created_by = (select auth.uid())
    and private.is_group_member(group_id)
    and private.is_group_member(group_id, paid_by)
    and (paid_to is null or private.is_group_member(group_id, paid_to))
  );
create policy shared_expenses_delete_own on public.shared_expenses for delete to authenticated
  using (created_by = (select auth.uid()) and private.is_group_member(group_id));

-- -----------------------------------------------------------------------------
-- Functions for the steps that change membership
-- -----------------------------------------------------------------------------
create or replace function public.create_shared_group(p_name text default 'Children')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  gid uuid;
  s record;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select display_name, currency into s from public.user_settings where user_id = uid;
  insert into public.shared_groups (name, currency, created_by)
  values (coalesce(nullif(btrim(p_name), ''), 'Children'), coalesce(s.currency, 'EUR'), uid)
  returning id into gid;
  insert into public.shared_group_members (group_id, user_id, display_name, share)
  values (gid, uid, coalesce(s.display_name, ''), 50);
  return gid;
end;
$$;

create or replace function public.invite_to_shared_group(p_group uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  addr text := lower(btrim(coalesce(p_email, '')));
begin
  if uid is null or not private.is_group_member(p_group) then
    raise exception 'Not a member of this group' using errcode = '42501';
  end if;
  if addr = private.my_email() then
    raise exception 'You cannot invite yourself' using errcode = '22023';
  end if;
  if (select count(*) from public.shared_group_members where group_id = p_group) >= 2 then
    raise exception 'This group already has two parents' using errcode = '23514';
  end if;
  insert into public.shared_group_invites (group_id, email, invited_by)
  values (p_group, addr, uid)
  on conflict (group_id, email) do nothing;
end;
$$;

create or replace function public.accept_shared_group_invite(p_invite uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv record;
  my_name text;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into inv from public.shared_group_invites
   where id = p_invite and email = private.my_email();
  if not found then
    raise exception 'Invite not found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.shared_group_members where group_id = inv.group_id) >= 2 then
    raise exception 'This group already has two parents' using errcode = '23514';
  end if;
  select display_name into my_name from public.user_settings where user_id = uid;
  insert into public.shared_group_members (group_id, user_id, display_name, share)
  values (inv.group_id, uid, coalesce(my_name, ''), 50)
  on conflict (group_id, user_id) do nothing;
  -- A full group needs no other open invites.
  delete from public.shared_group_invites where group_id = inv.group_id;
  return inv.group_id;
end;
$$;

-- Leaving removes you from the group. The last member to leave deletes it.
create or replace function public.leave_shared_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not private.is_group_member(p_group) then
    raise exception 'Not a member of this group' using errcode = '42501';
  end if;
  delete from public.shared_group_members where group_id = p_group and user_id = uid;
  if not exists (select 1 from public.shared_group_members where group_id = p_group) then
    delete from public.shared_groups where id = p_group;
  end if;
end;
$$;

-- p_my_share is only used for 'custom': the caller carries p_my_share percent,
-- the other parent the rest.
create or replace function public.set_shared_group_split(p_group uuid, p_mode text, p_my_share integer default 50)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not private.is_group_member(p_group) then
    raise exception 'Not a member of this group' using errcode = '42501';
  end if;
  if p_mode not in ('equal', 'custom', 'none') then
    raise exception 'Unknown split mode' using errcode = '22023';
  end if;
  if p_my_share is null or p_my_share < 0 or p_my_share > 100 then
    raise exception 'Share must be between 0 and 100' using errcode = '22023';
  end if;
  update public.shared_groups set split_mode = p_mode where id = p_group;
  if p_mode = 'custom' then
    update public.shared_group_members
       set share = case when user_id = uid then p_my_share else 100 - p_my_share end
     where group_id = p_group;
  end if;
end;
$$;

revoke all on function public.create_shared_group(text) from public, anon;
revoke all on function public.invite_to_shared_group(uuid, text) from public, anon;
revoke all on function public.accept_shared_group_invite(uuid) from public, anon;
revoke all on function public.leave_shared_group(uuid) from public, anon;
revoke all on function public.set_shared_group_split(uuid, text, integer) from public, anon;
grant execute on function public.create_shared_group(text) to authenticated;
grant execute on function public.invite_to_shared_group(uuid, text) to authenticated;
grant execute on function public.accept_shared_group_invite(uuid) to authenticated;
grant execute on function public.leave_shared_group(uuid) to authenticated;
grant execute on function public.set_shared_group_split(uuid, text, integer) to authenticated;
