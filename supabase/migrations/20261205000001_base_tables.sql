-- =====================================================================
-- TPRM Platform - Migration 001: base tables
-- profiles, vendors, audit_log  +  RLS  +  append-only audit trail
--
-- SYNTHETIC DATA ONLY. Never insert real vendor or employer data.
-- Run once in Supabase > SQL Editor. The whole script runs in one
-- transaction: if any line fails, nothing is applied.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Helper: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. profiles: one row per user, holds the role
--    Roles are assigned only by an admin in the SQL Editor.
--    Users cannot create or change their own profile (no self-promotion).
-- ---------------------------------------------------------------------
create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('admin', 'analyst')),
  display_name text not null check (char_length(display_name) between 1 and 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. Authorization helpers (used by RLS policies)
--    security definer so policies can read profiles without recursion.
--    "aal2" = the session passed MFA. Every staff action requires it.
-- ---------------------------------------------------------------------
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.user_id = auth.uid();
$$;

create or replace function public.has_mfa()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2';
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst');
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() = 'admin';
$$;

revoke all on function public.app_role() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.app_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.has_mfa() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. vendors
-- ---------------------------------------------------------------------
create table public.vendors (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 1 and 200),
  synthetic_tax_id  text check (synthetic_tax_id ~ '^[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}$'),
  service_category  text not null check (char_length(service_category) between 1 and 100),
  tier              smallint check (tier in (1, 2, 3)),
  status            text not null default 'draft'
                      check (status in ('draft', 'in_assessment', 'in_review', 'approved')),
  next_review_at    date,
  is_demo           boolean not null default false,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on column public.vendors.synthetic_tax_id is
  'FICTITIOUS CNPJ-format id. Never a real company.';

create index vendors_status_idx on public.vendors (status);
create index vendors_is_demo_idx on public.vendors (is_demo) where is_demo;

create trigger vendors_set_updated_at
  before update on public.vendors
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. audit_log: append-only
--    Written only by triggers. Nobody can UPDATE, DELETE or TRUNCATE,
--    not even admin or service_role (a trigger blocks it).
-- ---------------------------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,
  actor_role text,
  action     text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  entity     text not null,
  entity_id  text,
  before     jsonb,
  after      jsonb,
  ip_hash    text
);

create index audit_log_entity_idx on public.audit_log (entity, entity_id, at desc);

create or replace function public.audit_log_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only: % is not allowed', tg_op;
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function public.audit_log_block_changes();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_block_changes();

-- Generic audit trigger. security definer: it can write to audit_log
-- even though app users have no INSERT grant on it.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (
    auth.uid(),
    coalesce(public.app_role(), current_user::text),
    tg_op,
    tg_table_name,
    coalesce(v_after, v_before) ->> case tg_table_name when 'profiles' then 'user_id' else 'id' end,
    v_before,
    v_after
  );
  return null;
end;
$$;

revoke all on function public.audit_row_change() from public, anon, authenticated;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function public.audit_row_change();

create trigger vendors_audit
  after insert or update or delete on public.vendors
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.vendors   enable row level security;
alter table public.audit_log enable row level security;

alter table public.profiles  force row level security;
alter table public.vendors   force row level security;
alter table public.audit_log force row level security;

-- profiles: you see your own row; admin (with MFA) sees all. No writes from the app.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- vendors: anyone (including anonymous demo visitors) sees demo vendors only.
create policy vendors_select_demo on public.vendors
  for select to anon, authenticated
  using (is_demo);

-- vendors: staff with MFA see everything.
create policy vendors_select_staff on public.vendors
  for select to authenticated
  using ((select public.is_staff()));

create policy vendors_insert_staff on public.vendors
  for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()));

create policy vendors_update_staff on public.vendors
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy vendors_delete_admin on public.vendors
  for delete to authenticated
  using ((select public.is_admin()));

-- audit_log: only admin with MFA can read. No write policy at all.
create policy audit_log_select_admin on public.audit_log
  for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 7. Grants (auto-grant on new tables is OFF in this project,
--    so access is granted explicitly, table by table)
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.vendors, public.audit_log from anon, authenticated;

grant select                         on public.profiles  to authenticated;
grant select                         on public.vendors   to anon;
grant select, insert, update, delete on public.vendors   to authenticated;
grant select                         on public.audit_log to authenticated;

commit;
