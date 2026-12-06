-- =====================================================================
-- TPRM Platform - Migration 027: invite-only visitor (read-only demo)
--
--   Goal: publish the platform for people the admin invites (recruiters,
--   peers) without giving them any way to change data. Meant for the
--   separate DEMO project (synthetic seeds only), never for the working
--   project.
--
--   * new role "visitante": reads what program members read, writes
--     NOTHING. Enforced twice: the role is never in is_staff()/role
--     checks, and a statement trigger on every public table refuses any
--     insert/update/delete coming from a visitor session (also inside
--     security definer functions, because it looks at auth.uid()).
--   * access expires: profiles.access_expires_at (required for visitors,
--     max 30 days). After it, app_role() returns null and RLS shows
--     nothing. Same rule for anyone with an expiry set.
--   * invite: invite_visitor(email, name, days), admin or SQL Editor only.
--     It writes the signup allowlist (7 days, single use, existing Auth
--     Hook from 014) and a visitor_invites row. On first sign-in (e-mail
--     code) a trigger on auth.users creates the visitor profile.
--   * MFA: visitors pass the same aal2 gate as everyone (is_member()).
--   * access log: log_access() writes one row per visitor session
--     (deduplicated per 30 min) to access_log, append-only, admin reads.
--   * privacy between visitors: list_members() hides visitors from
--     everyone but the admin, so one invitee never sees another's name.
--   * closes the old anonymous read of demo rows (vendors_select_demo,
--     vendor_risks_select_demo): nobody without login reads anything.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 026.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Role and expiry on profiles
-- ---------------------------------------------------------------------
alter table public.profiles add column access_expires_at timestamptz;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'visitante'));

alter table public.profiles add constraint profiles_visitor_expires
  check (role <> 'visitante' or access_expires_at is not null);

-- Expired access = no role (same effect as deactivation).
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p
  where p.user_id = auth.uid() and p.is_active
    and (p.access_expires_at is null or p.access_expires_at > now());
$$;

-- Members read the program; visitors read the same, with MFA.
create or replace function public.is_member()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'visitante');
$$;

create or replace function public.is_visitor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'visitante');
$$;
revoke all on function public.is_visitor() from public, anon;
grant execute on function public.is_visitor() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Visitors never write: statement trigger on every public table
--    (checks the stored role, so an expired visitor is blocked too)
-- ---------------------------------------------------------------------
create or replace function public.block_visitor_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and public.is_visitor() then
    raise exception 'Somente leitura: visitante não altera dados';
  end if;
  return null;
end;
$$;
revoke all on function public.block_visitor_writes() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Invites and access log
-- ---------------------------------------------------------------------
create table public.visitor_invites (
  id            uuid primary key default gen_random_uuid(),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  display_name  text not null check (char_length(display_name) between 2 and 60),
  access_days   int  not null check (access_days between 1 and 30),
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  used_at       timestamptz
);
create unique index visitor_invites_email_open on public.visitor_invites (lower(email)) where used_at is null;

create table public.access_log (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  user_id  uuid not null,
  role     text
);
create index access_log_user_at on public.access_log (user_id, at desc);

create or replace function public.access_log_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Registro de acesso não pode ser alterado nem apagado';
end;
$$;
create trigger access_log_append_only
  before update or delete on public.access_log
  for each row execute function public.access_log_block_changes();

create trigger visitor_invites_audit
  after insert or update or delete on public.visitor_invites
  for each row execute function public.audit_row_change();

alter table public.visitor_invites enable row level security;
alter table public.visitor_invites force row level security;
alter table public.access_log enable row level security;
alter table public.access_log force row level security;

create policy visitor_invites_admin_select on public.visitor_invites
  for select to authenticated using ((select public.is_admin()));
create policy access_log_admin_select on public.access_log
  for select to authenticated using ((select public.is_admin()));

revoke all on public.visitor_invites, public.access_log from anon, authenticated;
grant select on public.visitor_invites, public.access_log to authenticated;

-- Admin (or SQL Editor, no user) invites a visitor.
create or replace function public.invite_visitor(p_email text, p_name text, p_days int default 30)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Somente admin convida visitante';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Acesso de visitante: de 1 a 30 dias';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Este e-mail já tem conta. Use extend_visitor para renovar o acesso';
  end if;
  if exists (select 1 from public.visitor_invites i where lower(i.email) = v_email and i.used_at is null) then
    raise exception 'Já existe convite aberto para este e-mail';
  end if;
  if exists (select 1 from public.vendor_contacts c where lower(c.email) = v_email) then
    raise exception 'Este e-mail é de contato de fornecedor';
  end if;
  insert into public.signup_allowlist (email, reason)
  values (v_email, 'Convite de visitante da demo (' || p_days || ' dias de acesso)');
  insert into public.visitor_invites (email, display_name, access_days)
  values (v_email, btrim(p_name), p_days)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.invite_visitor(text, text, int) from public, anon;
grant execute on function public.invite_visitor(text, text, int) to authenticated;

-- Admin renews or ends a visitor's access (0 days = ends now).
create or replace function public.extend_visitor(p_email text, p_days int)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz := now() + make_interval(days => p_days);
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Somente admin renova visitante';
  end if;
  if p_days not between 0 and 30 then
    raise exception 'Acesso de visitante: de 0 a 30 dias';
  end if;
  update public.profiles p set access_expires_at = v_until
   where p.role = 'visitante'
     and p.user_id = (select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)));
  if not found then
    raise exception 'Visitante não encontrado';
  end if;
  return v_until;
end;
$$;
revoke all on function public.extend_visitor(text, int) from public, anon;
grant execute on function public.extend_visitor(text, int) to authenticated;

-- First sign-in of an invited e-mail creates the visitor profile.
create or replace function public.create_visitor_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.visitor_invites;
begin
  select * into v_inv from public.visitor_invites i
   where lower(i.email) = lower(new.email) and i.used_at is null
   order by i.created_at desc limit 1;
  if v_inv.id is null then
    return new;
  end if;
  update public.visitor_invites set used_at = now() where id = v_inv.id;
  insert into public.profiles (user_id, role, display_name, access_expires_at)
  values (new.id, 'visitante', v_inv.display_name, now() + make_interval(days => v_inv.access_days))
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_visitor_profile() from public, anon, authenticated;

create trigger on_auth_user_created_visitor
  after insert on auth.users
  for each row execute function public.create_visitor_profile();

-- One row per visitor session (30 min window). Called by the app.
create or replace function public.log_access()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_mfa() then
    return;
  end if;
  if exists (select 1 from public.access_log a
              where a.user_id = auth.uid() and a.at > now() - interval '30 minutes') then
    return;
  end if;
  insert into public.access_log (user_id, role) values (auth.uid(), public.app_role());
end;
$$;
revoke all on function public.log_access() from public, anon;
grant execute on function public.log_access() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Attach the write blocker to every public table (except access_log,
--    written only by log_access) and let visitors see hiring requests
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'access_log'
  loop
    execute format(
      'create trigger zz_block_visitor_writes before insert or update or delete on public.%I
         for each statement execute function public.block_visitor_writes()', t);
  end loop;
end;
$$;

create policy vendor_requests_select_visitor on public.vendor_requests
  for select to authenticated
  using ((select public.has_mfa()) and (select public.app_role()) = 'visitante');

-- ---------------------------------------------------------------------
-- 5. Privacy between visitors: only the admin sees visitors listed
-- ---------------------------------------------------------------------
create or replace function public.list_members()
returns table (user_id uuid, display_name text, role text, area_id uuid, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, p.display_name, p.role, p.area_id, p.is_active
  from public.profiles p
  where public.is_member()
    and (p.role <> 'visitante' or public.is_admin() or p.user_id = auth.uid())
  order by p.display_name;
$$;

-- ---------------------------------------------------------------------
-- 6. No anonymous reads anymore (the demo is invite-only)
-- ---------------------------------------------------------------------
drop policy if exists vendors_select_demo on public.vendors;
drop policy if exists vendor_risks_select_demo on public.vendor_risks;
revoke select on public.vendors, public.vendor_risks from anon;

commit;
