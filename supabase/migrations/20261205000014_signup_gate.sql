-- =====================================================================
-- TPRM Platform - Migration 014: signup gate (closed sign-up)
--
--   Problem (accepted risk in 011): e-mail sign-ups must stay enabled so a
--   vendor contact can log in the first time with a one-time code. That
--   also let ANYONE create an empty auth account.
--
--   Fix: Supabase Auth Hook "Before User Created" (Free plan). Before any
--   new auth user is created, Auth calls hook_before_user_created(). It
--   only allows:
--     * an e-mail that is an ACTIVE vendor contact (vendor not ended), or
--     * an e-mail an admin put in signup_allowlist (new staff user),
--       valid for 7 days and single use.
--   Everything else is refused (403). Fail closed: no e-mail, phone,
--   anonymous or SSO sign-up gets in.
--
--   Market pattern: third-party portals are invite-only (the company
--   registers the contact; the contact never self-registers).
--
--   After running this script, turn the hook on in the dashboard:
--   Authentication > Auth Hooks > Add hook > Before User Created >
--   Postgres > schema public > function hook_before_user_created.
--
--   Residual risk: the reply to "send code" tells whether an e-mail is a
--   registered contact (403 vs 200). Low impact, and Supabase rate limits
--   apply. Refused attempts show in Authentication > Logs.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 013.
-- =====================================================================

begin;

-- Local test DBs do not have this Supabase role; the real project does.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. signup_allowlist: e-mails an admin pre-approved (new staff users)
-- ---------------------------------------------------------------------
create table public.signup_allowlist (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  reason      text not null check (char_length(reason) between 5 and 300),
  expires_at  timestamptz not null default now() + interval '7 days',
  used_at     timestamptz,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (expires_at <= created_at + interval '7 days')
);

create unique index signup_allowlist_email_open on public.signup_allowlist (lower(email)) where used_at is null;

-- Rows are immutable; the only change allowed is the hook marking used_at
-- (no logged-in user: Auth calls it as supabase_auth_admin).
create or replace function public.signup_allowlist_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.email := lower(btrim(new.email));
    new.used_at := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    if new.expires_at > now() + interval '7 days' then
      new.expires_at := now() + interval '7 days';
    end if;
    return new;
  end if;
  if old.used_at is null and new.used_at is not null
     and new.email = old.email and new.expires_at = old.expires_at and new.reason = old.reason
     and new.created_by is not distinct from old.created_by and new.created_at = old.created_at
     and auth.uid() is null then
    return new;
  end if;
  raise exception 'Liberação de cadastro não pode ser alterada; apague e crie outra';
end;
$$;

revoke all on function public.signup_allowlist_guard() from public, anon, authenticated;

create trigger signup_allowlist_guard
  before insert or update on public.signup_allowlist
  for each row execute function public.signup_allowlist_guard();

create trigger signup_allowlist_audit
  after insert or update or delete on public.signup_allowlist
  for each row execute function public.audit_row_change();

alter table public.signup_allowlist enable row level security;
alter table public.signup_allowlist force row level security;

create policy signup_allowlist_admin_select on public.signup_allowlist
  for select to authenticated using ((select public.is_admin()));
create policy signup_allowlist_admin_insert on public.signup_allowlist
  for insert to authenticated with check ((select public.is_admin()));
create policy signup_allowlist_admin_delete on public.signup_allowlist
  for delete to authenticated using ((select public.is_admin()));

revoke all on public.signup_allowlist from anon, authenticated;
grant select, delete on public.signup_allowlist to authenticated;
grant insert (email, reason, expires_at) on public.signup_allowlist to authenticated;

-- ---------------------------------------------------------------------
-- 2. The hook. Called by Supabase Auth (role supabase_auth_admin) only.
-- ---------------------------------------------------------------------
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event -> 'user' ->> 'email', '')));
  v_allow uuid;
  v_deny  jsonb := jsonb_build_object('error', jsonb_build_object(
                     'http_code', 403,
                     'message', 'Cadastro não permitido. Peça acesso à empresa contratante.'));
begin
  if v_email = '' or coalesce((event -> 'user' ->> 'is_anonymous')::boolean, false) then
    return v_deny;
  end if;

  -- Active vendor contact (same rule the portal uses to grant access).
  if exists (
    select 1 from public.vendor_contacts c
    join public.vendors v on v.id = c.vendor_id
    where lower(c.email) = v_email and c.active and v.status <> 'encerrado'
  ) then
    return '{}'::jsonb;
  end if;

  -- Staff e-mail pre-approved by an admin: single use, until it expires.
  update public.signup_allowlist
     set used_at = now()
   where id = (select a.id from public.signup_allowlist a
                where lower(a.email) = v_email and a.used_at is null and a.expires_at > now()
                order by a.created_at limit 1)
  returning id into v_allow;
  if v_allow is not null then
    return '{}'::jsonb;
  end if;

  return v_deny;
end;
$$;

revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------
-- 3. Audit helper: auth accounts with no access (created before this gate).
--    Admin only. Review, then delete them in Authentication > Users.
-- ---------------------------------------------------------------------
create or replace function public.orphan_auth_users()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at
    from auth.users u
   where (public.is_admin() or auth.uid() is null)
     and not exists (select 1 from public.profiles p where p.user_id = u.id)
     and not exists (select 1 from public.vendor_contacts c where c.user_id = u.id or (lower(c.email) = lower(u.email) and c.active))
   order by u.created_at;
$$;

revoke all on function public.orphan_auth_users() from public, anon;
grant execute on function public.orphan_auth_users() to authenticated;

commit;
