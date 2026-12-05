-- =====================================================================
-- TPRM Platform - Migration 003: risk-acceptance approval matrix
--
--   Residual risk            Who approves                    Max validity
--   Low (1-4) / Moderate     risk owner                      12 months
--   High (10-16)             risk owner + CISO               6 months
--   Critical (20-25) or      risk owner + committee/board    3 months
--   critical vendor
--
-- The analyst who records a risk or requests the acceptance never approves.
-- One person cannot sign two levels of the same acceptance.
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 002.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. New roles
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee'));

-- Anyone in the program (any role, with MFA) can read vendors and risks.
create or replace function public.is_member()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee');
$$;

revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- Names of program members, for "risk owner" pickers and the approval trail.
-- Returns only id, name and role (no e-mail), and only to members.
create or replace function public.list_members()
returns table (user_id uuid, display_name text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, p.display_name, p.role
  from public.profiles p
  where public.is_member()
  order by p.display_name;
$$;

revoke all on function public.list_members() from public, anon;
grant execute on function public.list_members() to authenticated;

drop policy if exists vendors_select_staff on public.vendors;
create policy vendors_select_member on public.vendors
  for select to authenticated
  using ((select public.is_member()));

drop policy if exists vendor_risks_select_staff on public.vendor_risks;
create policy vendor_risks_select_member on public.vendor_risks
  for select to authenticated
  using ((select public.is_member()));

drop policy if exists risk_acceptances_select_staff on public.risk_acceptances;
create policy risk_acceptances_select_member on public.risk_acceptances
  for select to authenticated
  using ((select public.is_member()));

-- ---------------------------------------------------------------------
-- 2. Risk owner as a real user
-- ---------------------------------------------------------------------
alter table public.vendor_risks
  add column risk_owner_id uuid references auth.users (id) on delete set null;

create index vendor_risks_owner_idx on public.vendor_risks (risk_owner_id);

create or replace function public.vendor_risks_owner_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.risk_owner_id is not null
     and (tg_op = 'INSERT' or new.risk_owner_id is distinct from old.risk_owner_id)
     and not exists (select 1 from public.profiles p where p.user_id = new.risk_owner_id and p.role = 'risk_owner') then
    raise exception 'Dono do risco precisa ter o papel "dono de risco"';
  end if;
  return new;
end;
$$;

revoke all on function public.vendor_risks_owner_check() from public, anon, authenticated;

create trigger vendor_risks_owner_check
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_owner_check();

-- ---------------------------------------------------------------------
-- 3. Acceptance: required levels computed by the database
-- ---------------------------------------------------------------------
alter table public.risk_acceptances
  add column required_levels text[] not null default '{}';

create or replace function public.risk_acceptances_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_risk   public.vendor_risks%rowtype;
  v_crit   boolean;
  v_months int;
begin
  -- Internal status changes made by the approval flow.
  if tg_op = 'UPDATE' and coalesce(current_setting('app.approval_flow', true), 'off') = 'on' then
    if new.risk_id <> old.risk_id or new.justification <> old.justification
       or new.valid_until <> old.valid_until or new.required_levels <> old.required_levels then
      raise exception 'Só o status do aceite pode mudar no fluxo de aprovação';
    end if;
    return new;
  end if;

  -- SQL Editor (no JWT, database owner): trusted admin path used by the demo seed.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Aceite de risco é decidido pela alçada (tabela acceptance_approvals), não editado direto';
  end if;

  -- INSERT by an app user
  select * into v_risk from public.vendor_risks where id = new.risk_id;
  if v_risk.risk_owner_id is null then
    raise exception 'Defina o dono do risco antes de pedir o aceite';
  end if;
  select is_critical into v_crit from public.vendors where id = v_risk.vendor_id;

  if v_risk.residual_score >= 20 or v_crit then
    new.required_levels := array['owner', 'committee'];
    v_months := 3;
  elsif v_risk.residual_score >= 10 then
    new.required_levels := array['owner', 'ciso'];
    v_months := 6;
  else
    new.required_levels := array['owner'];
    v_months := 12;
  end if;

  if new.valid_until <= current_date or new.valid_until > (current_date + make_interval(months => v_months))::date then
    raise exception 'Validade do aceite deve ser futura e de no máximo % meses para este nível de risco', v_months;
  end if;

  new.status := 'pendente';
  new.requested_by := auth.uid();
  new.decided_by := null;
  new.decided_at := null;
  return new;
end;
$$;

-- Direct updates are no longer allowed from the app.
drop policy if exists risk_acceptances_update_staff on public.risk_acceptances;
revoke update on public.risk_acceptances from authenticated;

-- ---------------------------------------------------------------------
-- 4. acceptance_approvals: one signature per level, insert-only
-- ---------------------------------------------------------------------
create table public.acceptance_approvals (
  id             uuid primary key default gen_random_uuid(),
  acceptance_id  uuid not null references public.risk_acceptances (id) on delete cascade,
  level          text not null check (level in ('owner', 'ciso', 'committee')),
  approver_id    uuid not null default auth.uid() references auth.users (id) on delete set null,
  decision       text not null check (decision in ('aprovado', 'rejeitado')),
  note           text check (char_length(note) <= 1000),
  decided_at     timestamptz not null default now(),
  unique (acceptance_id, level),
  unique (acceptance_id, approver_id)
);

create or replace function public.acceptance_approvals_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acc  public.risk_acceptances%rowtype;
  v_risk public.vendor_risks%rowtype;
  v_role text := public.app_role();
begin
  if auth.uid() is null then
    raise exception 'Aprovação exige um usuário autenticado';
  end if;

  select * into v_acc from public.risk_acceptances where id = new.acceptance_id;
  select * into v_risk from public.vendor_risks where id = v_acc.risk_id;

  if v_acc.status <> 'pendente' then
    raise exception 'Este aceite já foi decidido';
  end if;
  if not (new.level = any (v_acc.required_levels)) then
    raise exception 'Este nível de aprovação não é exigido para este aceite';
  end if;
  if auth.uid() = v_acc.requested_by or auth.uid() = v_risk.created_by then
    raise exception 'Segregação de funções: quem registrou o risco ou pediu o aceite não pode aprovar';
  end if;
  if new.level = 'owner' and auth.uid() is distinct from v_risk.risk_owner_id then
    raise exception 'Só o dono deste risco pode assinar o nível "dono do risco"';
  end if;
  if new.level = 'ciso' and v_role <> 'ciso' then
    raise exception 'Só o CISO pode assinar este nível';
  end if;
  if new.level = 'committee' and v_role <> 'committee' then
    raise exception 'Só o comitê ou a diretoria pode assinar este nível';
  end if;

  new.approver_id := auth.uid();
  new.decided_at := now();
  return new;
end;
$$;

revoke all on function public.acceptance_approvals_guard() from public, anon, authenticated;

create trigger acceptance_approvals_guard
  before insert on public.acceptance_approvals
  for each row execute function public.acceptance_approvals_guard();

-- After each signature: a rejection closes the request; all levels approved
-- approves it (which moves the risk to "aceito" through risk_acceptances_apply).
create or replace function public.acceptance_approvals_apply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_required text[];
  v_done int;
begin
  select required_levels into v_required from public.risk_acceptances where id = new.acceptance_id;

  perform set_config('app.approval_flow', 'on', true);
  if new.decision = 'rejeitado' then
    update public.risk_acceptances
      set status = 'rejeitado', decided_by = new.approver_id, decided_at = now(), decision_note = new.note
      where id = new.acceptance_id;
  else
    select count(*) into v_done from public.acceptance_approvals
      where acceptance_id = new.acceptance_id and decision = 'aprovado';
    if v_done >= cardinality(v_required) then
      update public.risk_acceptances
        set status = 'aprovado', decided_by = new.approver_id, decided_at = now(), decision_note = new.note
        where id = new.acceptance_id;
    end if;
  end if;
  perform set_config('app.approval_flow', 'off', true);
  return null;
end;
$$;

revoke all on function public.acceptance_approvals_apply() from public, anon, authenticated;

create trigger acceptance_approvals_apply
  after insert on public.acceptance_approvals
  for each row execute function public.acceptance_approvals_apply();

create trigger acceptance_approvals_audit
  after insert or update or delete on public.acceptance_approvals
  for each row execute function public.audit_row_change();

-- Signatures are never edited or deleted. The only exception is the
-- admin-only demo purge (and the demo seed), which cascades from vendors.
create or replace function public.acceptance_approvals_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.demo_purge', true), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Assinatura de aceite não pode ser alterada nem apagada';
end;
$$;

create trigger acceptance_approvals_no_change
  before update or delete on public.acceptance_approvals
  for each row execute function public.acceptance_approvals_block_changes();

alter table public.acceptance_approvals enable row level security;
alter table public.acceptance_approvals force row level security;

create policy acceptance_approvals_select_member on public.acceptance_approvals
  for select to authenticated
  using ((select public.is_member()));

create policy acceptance_approvals_insert_member on public.acceptance_approvals
  for insert to authenticated
  with check ((select public.is_member()));

revoke all on public.acceptance_approvals from anon, authenticated;
grant select, insert on public.acceptance_approvals to authenticated;

-- Demo purge must be able to cascade through signatures of demo vendors only.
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
  perform set_config('app.demo_purge', 'off', true);
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Approver queue: pending acceptances the current user can sign
-- ---------------------------------------------------------------------
create or replace function public.my_pending_approvals()
returns table (acceptance_id uuid, level text, risk_id uuid, vendor_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, l.level, r.id, r.vendor_id
  from public.risk_acceptances a
  join public.vendor_risks r on r.id = a.risk_id
  cross join lateral unnest(a.required_levels) as l(level)
  where public.is_member()
    and a.status = 'pendente'
    and auth.uid() is distinct from a.requested_by
    and auth.uid() is distinct from r.created_by
    and not exists (select 1 from public.acceptance_approvals x where x.acceptance_id = a.id and x.level = l.level)
    and not exists (select 1 from public.acceptance_approvals x where x.acceptance_id = a.id and x.approver_id = auth.uid())
    and (
      (l.level = 'owner' and r.risk_owner_id = auth.uid())
      or (l.level = 'ciso' and public.app_role() = 'ciso')
      or (l.level = 'committee' and public.app_role() = 'committee')
    );
$$;

revoke all on function public.my_pending_approvals() from public, anon;
grant execute on function public.my_pending_approvals() to authenticated;

commit;
