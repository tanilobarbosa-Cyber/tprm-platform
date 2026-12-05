-- =====================================================================
-- TPRM Platform - Migration 004 (I1c): vendor intake and automatic owner
--
--   * business_areas with a manager (in a real company: synced from the
--     IdP via SCIM; here: maintained by the admin, fictitious data only)
--   * vendor_requests: the hiring request that starts the lifecycle
--   * vendor business owner = requester (if eligible) or area manager
--   * every new risk inherits the vendor's business owner
--   * changing an owner requires a reason (kept in the audit trail)
--   * deactivating a person moves their vendors and open risks to the
--     area manager and flags them as "owner transferred"
--   * analysts and admins are never owners
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 003.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Business areas and people
-- ---------------------------------------------------------------------
create table public.business_areas (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 2 and 100),
  manager_id  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger business_areas_set_updated_at
  before update on public.business_areas
  for each row execute function public.set_updated_at();

alter table public.profiles
  add column area_id   uuid references public.business_areas (id) on delete set null,
  add column is_active boolean not null default true;

-- Owners must be active people with the risk_owner role.
create or replace function public.is_eligible_owner(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = p_user and p.role = 'risk_owner' and p.is_active
  );
$$;

revoke all on function public.is_eligible_owner(uuid) from public, anon;
grant execute on function public.is_eligible_owner(uuid) to authenticated;

-- A deactivated person has no role: app_role() returns null, so
-- is_staff(), is_admin() and is_member() all deny access at once.
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.user_id = auth.uid() and p.is_active;
$$;

-- Admin assigns a person to an area (profiles has no app write path).
create or replace function public.set_member_area(p_user uuid, p_area uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode alterar a área de uma pessoa';
  end if;
  update public.profiles set area_id = p_area where user_id = p_user;
end;
$$;

revoke all on function public.set_member_area(uuid, uuid) from public, anon;
grant execute on function public.set_member_area(uuid, uuid) to authenticated;

create or replace function public.business_areas_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.manager_id is not null and not public.is_eligible_owner(new.manager_id) then
    raise exception 'Gestor da área precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;
  return new;
end;
$$;

revoke all on function public.business_areas_check() from public, anon, authenticated;

create trigger business_areas_check
  before insert or update on public.business_areas
  for each row execute function public.business_areas_check();

-- list_members now also returns area and active flag (still no e-mail).
drop function if exists public.list_members();
create function public.list_members()
returns table (user_id uuid, display_name text, role text, area_id uuid, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, p.display_name, p.role, p.area_id, p.is_active
  from public.profiles p
  where public.is_member()
  order by p.display_name;
$$;

revoke all on function public.list_members() from public, anon;
grant execute on function public.list_members() to authenticated;

-- ---------------------------------------------------------------------
-- 2. vendor_requests: the hiring request (intake)
-- ---------------------------------------------------------------------
create table public.vendor_requests (
  id                   uuid primary key default gen_random_uuid(),
  requester_id         uuid not null default auth.uid() references auth.users (id) on delete set null,
  area_id              uuid not null references public.business_areas (id),
  vendor_name          text not null check (char_length(vendor_name) between 2 and 200),
  service_description  text not null check (char_length(service_description) between 10 and 2000),
  business_need        text not null check (char_length(business_need) between 10 and 2000),
  solution_type        text check (solution_type in
    ('saas', 'api', 'conector', 'addon', 'arquivo', 'on_premise', 'servico', 'ia')),
  handles_personal_data boolean not null default false,
  expected_start       date,
  status               text not null default 'enviada'
    check (status in ('enviada', 'em_avaliacao', 'recusada')),
  decision_note        text check (char_length(decision_note) <= 1000),
  vendor_id            uuid references public.vendors (id) on delete set null,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index vendor_requests_status_idx on public.vendor_requests (status, created_at desc);

create trigger vendor_requests_set_updated_at
  before update on public.vendor_requests
  for each row execute function public.set_updated_at();

create or replace function public.vendor_requests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new; -- SQL Editor / seed
  end if;
  if tg_op = 'INSERT' then
    new.requester_id := auth.uid();
    new.status := 'enviada';
    new.vendor_id := null;
    return new;
  end if;
  -- Only the triage fields may change after submission.
  if new.requester_id is distinct from old.requester_id or new.area_id <> old.area_id
     or new.vendor_name <> old.vendor_name or new.service_description <> old.service_description
     or new.business_need <> old.business_need then
    raise exception 'A solicitação não pode ser alterada depois de enviada';
  end if;
  if old.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;
  if new.status = 'recusada' and coalesce(char_length(trim(new.decision_note)), 0) < 10 then
    raise exception 'Informe o motivo da recusa (mínimo 10 caracteres)';
  end if;
  if new.status = 'em_avaliacao' and new.vendor_id is null then
    raise exception 'Use "Iniciar avaliação" para aceitar a solicitação';
  end if;
  return new;
end;
$$;

create trigger vendor_requests_guard
  before insert or update on public.vendor_requests
  for each row execute function public.vendor_requests_guard();

create trigger vendor_requests_audit
  after insert or update or delete on public.vendor_requests
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 3. vendors: area, business owner, link to the request
-- ---------------------------------------------------------------------
alter table public.vendors
  add column area_id             uuid references public.business_areas (id) on delete set null,
  add column business_owner_id   uuid references auth.users (id) on delete set null,
  add column request_id          uuid references public.vendor_requests (id) on delete set null,
  add column owner_change_reason text check (char_length(owner_change_reason) <= 500),
  add column owner_transferred_at timestamptz;

create index vendors_owner_idx on public.vendors (business_owner_id);

create or replace function public.vendors_business_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.vendor_requests%rowtype;
begin
  -- Inherit area and owner from the request on creation.
  if tg_op = 'INSERT' and new.request_id is not null then
    select * into v_req from public.vendor_requests where id = new.request_id;
    new.area_id := coalesce(new.area_id, v_req.area_id);
    if new.business_owner_id is null and public.is_eligible_owner(v_req.requester_id) then
      new.business_owner_id := v_req.requester_id;
    end if;
  end if;

  -- Fallback: area manager.
  if new.business_owner_id is null and new.area_id is not null then
    select manager_id into new.business_owner_id from public.business_areas where id = new.area_id;
  end if;

  if new.business_owner_id is not null
     and (tg_op = 'INSERT' or new.business_owner_id is distinct from old.business_owner_id)
     and not public.is_eligible_owner(new.business_owner_id) then
    raise exception 'Dono de negócio precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;

  if tg_op = 'UPDATE' and old.business_owner_id is not null
     and new.business_owner_id is distinct from old.business_owner_id
     and auth.uid() is not null
     and coalesce(current_setting('app.owner_transfer', true), 'off') <> 'on' then
    if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
       or new.owner_change_reason is not distinct from old.owner_change_reason then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono de negócio';
    end if;
    new.owner_transferred_at := null;
  end if;

  return new;
end;
$$;

revoke all on function public.vendors_business_owner() from public, anon, authenticated;

-- Runs after vendors_compute (alphabetical order of BEFORE triggers).
create trigger vendors_d_business_owner
  before insert or update on public.vendors
  for each row execute function public.vendors_business_owner();

-- ---------------------------------------------------------------------
-- 4. vendor_risks: inherit the owner; reasoned reassignment
-- ---------------------------------------------------------------------
alter table public.vendor_risks
  add column owner_change_reason  text check (char_length(owner_change_reason) <= 500),
  add column owner_transferred_at timestamptz;

create or replace function public.vendor_risks_inherit_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.risk_owner_id is null then
    select business_owner_id into new.risk_owner_id from public.vendors where id = new.vendor_id;
  end if;

  if tg_op = 'UPDATE' and old.risk_owner_id is not null
     and new.risk_owner_id is distinct from old.risk_owner_id
     and auth.uid() is not null
     and coalesce(current_setting('app.owner_transfer', true), 'off') <> 'on' then
    if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
       or new.owner_change_reason is not distinct from old.owner_change_reason then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono do risco';
    end if;
    new.owner_transferred_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.vendor_risks_inherit_owner() from public, anon, authenticated;

-- "i" runs before "owner_check" (alphabetical), so the inherited owner is validated too.
create trigger vendor_risks_inherit_owner
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_inherit_owner();

-- The 003 owner check now also requires an active person.
create or replace function public.vendor_risks_owner_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.risk_owner_id is not null
     and (tg_op = 'INSERT' or new.risk_owner_id is distinct from old.risk_owner_id)
     and not public.is_eligible_owner(new.risk_owner_id) then
    raise exception 'Dono do risco precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Staff: turn a request into a vendor (one step, audited)
-- ---------------------------------------------------------------------
create or replace function public.start_vendor_assessment(p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.vendor_requests%rowtype;
  v_vendor uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode iniciar a avaliação';
  end if;
  select * into v_req from public.vendor_requests where id = p_request for update;
  if v_req.id is null or v_req.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;

  insert into public.vendors (name, service_category, solution_type, status, request_id, area_id, is_demo, created_by,
                              t_data_type)
  values (v_req.vendor_name, left(v_req.service_description, 100), v_req.solution_type, 'em_due_diligence',
          v_req.id, v_req.area_id, v_req.is_demo, auth.uid(),
          case when v_req.handles_personal_data then 'pessoal' else null end)
  returning id into v_vendor;

  update public.vendor_requests set status = 'em_avaliacao', vendor_id = v_vendor where id = p_request;
  return v_vendor;
end;
$$;

revoke all on function public.start_vendor_assessment(uuid) from public, anon;
grant execute on function public.start_vendor_assessment(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Admin: deactivate a person and transfer ownership to area managers
-- ---------------------------------------------------------------------
create or replace function public.deactivate_member(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_n integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode desativar pessoas';
  end if;
  if p_user = auth.uid() then
    raise exception 'Você não pode desativar a si mesmo';
  end if;

  update public.profiles set is_active = false where user_id = p_user;
  update public.business_areas set manager_id = null where manager_id = p_user;

  perform set_config('app.owner_transfer', 'on', true);

  update public.vendors v
     set business_owner_id = a.manager_id,
         owner_change_reason = 'Dono anterior desativado: transferido ao gestor da área',
         owner_transferred_at = now()
    from public.business_areas a
   where v.business_owner_id = p_user and a.id = v.area_id;
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  -- Vendors without area: owner cleared, still flagged.
  update public.vendors
     set business_owner_id = null,
         owner_change_reason = 'Dono anterior desativado: sem área definida',
         owner_transferred_at = now()
   where business_owner_id = p_user;
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  update public.vendor_risks r
     set risk_owner_id = v.business_owner_id,
         owner_change_reason = 'Dono anterior desativado: transferido ao dono de negócio atual',
         owner_transferred_at = now()
    from public.vendors v
   where r.risk_owner_id = p_user and v.id = r.vendor_id and r.status <> 'encerrado';
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  perform set_config('app.owner_transfer', 'off', true);
  return v_count;
end;
$$;

revoke all on function public.deactivate_member(uuid) from public, anon;
grant execute on function public.deactivate_member(uuid) to authenticated;

-- Demo purge now also removes demo requests.
create or replace function public.purge_demo_data()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode limpar os dados de demonstração';
  end if;
  perform set_config('app.demo_purge', 'on', true);
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  delete from public.vendor_requests where is_demo;
  perform set_config('app.demo_purge', 'off', true);
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. RLS, grants, audit
-- ---------------------------------------------------------------------
create trigger business_areas_audit
  after insert or update or delete on public.business_areas
  for each row execute function public.audit_row_change();

alter table public.business_areas  enable row level security;
alter table public.vendor_requests enable row level security;
alter table public.business_areas  force row level security;
alter table public.vendor_requests force row level security;

create policy business_areas_select_member on public.business_areas
  for select to authenticated using ((select public.is_member()));
create policy business_areas_write_admin on public.business_areas
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Requests: any member can submit; requester sees own; staff see and triage all.
create policy vendor_requests_select on public.vendor_requests
  for select to authenticated
  using ((select public.is_staff()) or (requester_id = (select auth.uid()) and (select public.is_member())));
create policy vendor_requests_insert_member on public.vendor_requests
  for insert to authenticated
  with check ((select public.is_member()));
create policy vendor_requests_update_staff on public.vendor_requests
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

revoke all on public.business_areas, public.vendor_requests from anon, authenticated;
grant select, insert, update, delete on public.business_areas to authenticated;
grant select, insert, update on public.vendor_requests to authenticated;

commit;
