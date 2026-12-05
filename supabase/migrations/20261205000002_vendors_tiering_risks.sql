-- =====================================================================
-- TPRM Platform - Migration 002 (I1): vendor inventory, tiering,
-- critical-vendor flag, third-party risk register, risk acceptance
-- with segregation of duties, demo-data purge.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 001.
-- The whole script runs in one transaction.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. vendors: lifecycle status, owner, contact, solution type,
--    tiering answers, criticality answers and confirmation
-- ---------------------------------------------------------------------
alter table public.vendors drop constraint if exists vendors_status_check;

update public.vendors set status = case status
  when 'draft' then 'planejado'
  when 'approved' then 'ativo'
  else 'em_due_diligence'
end;

alter table public.vendors
  alter column status set default 'planejado',
  add constraint vendors_status_check check (status in
    ('planejado', 'em_due_diligence', 'em_contratacao', 'ativo', 'em_offboarding', 'encerrado')),

  add column internal_owner   text check (char_length(internal_owner) <= 120),
  add column contact_email    text check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column solution_type    text check (solution_type in
    ('saas', 'api', 'conector', 'addon', 'arquivo', 'on_premise', 'servico', 'ia')),

  -- Tiering (SPEC 5.1). The tier is computed by the database, never by the browser.
  add column t_data_type      text check (t_data_type in ('nenhum', 'pessoal', 'sensivel')),
  add column t_access_level   text check (t_access_level in ('nenhum', 'dados', 'logico')),
  add column t_business_crit  text check (t_business_crit in ('baixa', 'media', 'alta')),
  add column t_volume         text check (t_volume in ('baixo', 'medio', 'alto')),
  add column tier_score       smallint,

  -- Criticality (SPEC 5.1b): dependency, not risk.
  add column c_essential_process    boolean not null default false,
  add column c_hard_to_replace      boolean not null default false,
  add column c_no_alternative       boolean not null default false,
  add column c_downtime_over_limit  boolean not null default false,
  add column c_sensitive_at_scale   boolean not null default false,
  add column c_regulatory           boolean not null default false,
  add column critical_suggested     boolean not null default false,
  add column is_critical            boolean not null default false,
  add column critical_justification text check (char_length(critical_justification) <= 1000),
  add column critical_confirmed_by  uuid references auth.users (id) on delete set null,
  add column critical_confirmed_at  timestamptz,
  add column exit_plan              text check (char_length(exit_plan) <= 2000),
  add column executive_owner        text check (char_length(executive_owner) <= 120),

  -- Demo vendors may only use the reserved example.com domain (RFC 2606),
  -- so no invitation can ever reach a real mailbox.
  add constraint vendors_demo_email_reserved check (
    not is_demo or contact_email is null or contact_email ~* '@example\.com$'
  );

create index vendors_tier_idx on public.vendors (tier);
create index vendors_critical_idx on public.vendors (is_critical) where is_critical;

create or replace function public.vendors_compute()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_score smallint;
  v_tier  smallint;
  v_others int;
begin
  -- Tier: computed from the answers. Any value sent by the client is ignored.
  if new.t_data_type is null or new.t_access_level is null
     or new.t_business_crit is null or new.t_volume is null then
    v_score := null;
    v_tier := null;
  else
    v_score :=
      (case new.t_data_type when 'nenhum' then 0 when 'pessoal' then 2 else 4 end) +
      (case new.t_access_level when 'nenhum' then 0 when 'dados' then 2 else 4 end) +
      (case new.t_business_crit when 'baixa' then 0 when 'media' then 2 else 4 end) +
      (case new.t_volume when 'baixo' then 0 when 'medio' then 1 else 2 end);
    v_tier := case when v_score >= 10 then 1 when v_score >= 5 then 2 else 3 end;
  end if;

  new.tier_score := v_score;
  new.tier := v_tier;

  if v_tier is null then
    new.next_review_at := null;
  elsif tg_op = 'INSERT' or old.tier is distinct from v_tier or new.next_review_at is null then
    new.next_review_at := current_date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 else 36 end);
  end if;

  -- Criticality suggestion: essential process + one more "yes", or regulatory.
  v_others := new.c_hard_to_replace::int + new.c_no_alternative::int
            + new.c_downtime_over_limit::int + new.c_sensitive_at_scale::int;
  new.critical_suggested := (new.c_essential_process and v_others >= 1) or new.c_regulatory;

  -- Confirming or removing the critical flag is a human decision with a reason.
  if (tg_op = 'INSERT' and new.is_critical)
     or (tg_op = 'UPDATE' and new.is_critical is distinct from old.is_critical) then
    if coalesce(char_length(trim(new.critical_justification)), 0) < 10 then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para marcar ou desmarcar fornecedor crítico';
    end if;
    new.critical_confirmed_by := auth.uid();
    new.critical_confirmed_at := now();
  elsif tg_op = 'UPDATE' then
    new.critical_confirmed_by := old.critical_confirmed_by;
    new.critical_confirmed_at := old.critical_confirmed_at;
  end if;

  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

create trigger vendors_compute
  before insert or update on public.vendors
  for each row execute function public.vendors_compute();

-- ---------------------------------------------------------------------
-- 2. Risk level helper (SPEC 5.1c): 1-4 baixo, 5-9 medio, 10-16 alto, 20-25 critico
-- ---------------------------------------------------------------------
create or replace function public.risk_level(score int)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when score is null then null
    when score >= 20 then 'critico'
    when score >= 10 then 'alto'
    when score >= 5 then 'medio'
    else 'baixo'
  end;
$$;

grant execute on function public.risk_level(int) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. vendor_risks: third-party risk register
-- ---------------------------------------------------------------------
create table public.vendor_risks (
  id                  uuid primary key default gen_random_uuid(),
  vendor_id           uuid not null references public.vendors (id) on delete cascade,
  title               text not null check (char_length(title) between 3 and 200),
  category            text not null check (category in
    ('seguranca', 'privacidade', 'continuidade', 'concentracao', 'financeiro', 'regulatorio', 'reputacao')),
  likelihood          smallint not null check (likelihood between 1 and 5),
  impact              smallint not null check (impact between 1 and 5),
  inherent_score      smallint generated always as (likelihood * impact) stored,
  existing_controls   text check (char_length(existing_controls) <= 2000),
  residual_likelihood smallint not null check (residual_likelihood between 1 and 5),
  residual_impact     smallint not null check (residual_impact between 1 and 5),
  residual_score      smallint generated always as (residual_likelihood * residual_impact) stored,
  response            text not null default 'tratar' check (response in ('tratar', 'aceitar', 'evitar', 'transferir')),
  owner_name          text check (char_length(owner_name) <= 120),
  due_date            date,
  status              text not null default 'aberto' check (status in ('aberto', 'em_tratamento', 'aceito', 'encerrado')),
  created_by          uuid default auth.uid() references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- Controls can only lower the risk, never raise it.
  constraint vendor_risks_residual_le_inherent check (
    residual_likelihood <= likelihood and residual_impact <= impact
  )
);

create index vendor_risks_vendor_idx on public.vendor_risks (vendor_id);
create index vendor_risks_open_idx on public.vendor_risks (residual_score desc) where status <> 'encerrado';

create trigger vendor_risks_set_updated_at
  before update on public.vendor_risks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. risk_acceptances: formal acceptance with segregation of duties
-- ---------------------------------------------------------------------
create table public.risk_acceptances (
  id             uuid primary key default gen_random_uuid(),
  risk_id        uuid not null references public.vendor_risks (id) on delete cascade,
  requested_by   uuid default auth.uid() references auth.users (id) on delete set null,
  justification  text not null check (char_length(trim(justification)) between 20 and 2000),
  valid_until    date not null,
  status         text not null default 'pendente' check (status in ('pendente', 'aprovado', 'rejeitado')),
  decided_by     uuid references auth.users (id) on delete set null,
  decided_at     timestamptz,
  decision_note  text check (char_length(decision_note) <= 1000),
  created_at     timestamptz not null default now()
);

create index risk_acceptances_risk_idx on public.risk_acceptances (risk_id, created_at desc);
create unique index risk_acceptances_one_pending on public.risk_acceptances (risk_id) where status = 'pendente';

create or replace function public.risk_acceptances_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_risk_creator uuid;
begin
  -- App users (with a JWT) follow every rule. The SQL Editor (no JWT,
  -- database owner) is the trusted admin path used by the demo seed; it is
  -- still recorded in audit_log with its database role.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pendente' then
      raise exception 'Um aceite de risco começa sempre como pendente';
    end if;
    if new.valid_until <= current_date or new.valid_until > current_date + 365 then
      raise exception 'Validade do aceite deve ser futura e de no máximo 12 meses';
    end if;
    new.requested_by := auth.uid();
    new.decided_by := null;
    new.decided_at := null;
    return new;
  end if;

  -- UPDATE: only the decision may change, once.
  if old.status <> 'pendente' then
    raise exception 'Aceite de risco já decidido: não pode ser alterado';
  end if;
  if new.risk_id <> old.risk_id or new.justification <> old.justification
     or new.valid_until <> old.valid_until
     or new.requested_by is distinct from old.requested_by then
    raise exception 'Só a decisão do aceite pode ser alterada';
  end if;

  select created_by into v_risk_creator from public.vendor_risks where id = new.risk_id;

  if auth.uid() = old.requested_by or auth.uid() = v_risk_creator then
    raise exception 'Segregação de funções: quem registrou o risco ou pediu o aceite não pode decidir';
  end if;

  new.decided_by := auth.uid();
  new.decided_at := now();
  return new;
end;
$$;

revoke all on function public.risk_acceptances_guard() from public, anon, authenticated;

create trigger risk_acceptances_guard
  before insert or update on public.risk_acceptances
  for each row execute function public.risk_acceptances_guard();

-- An approved acceptance moves the risk to "aceito" (security definer so the
-- status change happens even though the risk itself was not edited).
create or replace function public.risk_acceptances_apply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status <> 'aprovado') then
    perform set_config('app.acceptance_ok', 'on', true);
    update public.vendor_risks set status = 'aceito', response = 'aceitar' where id = new.risk_id;
    perform set_config('app.acceptance_ok', 'off', true);
  end if;
  return null;
end;
$$;

revoke all on function public.risk_acceptances_apply() from public, anon, authenticated;

create trigger risk_acceptances_apply
  after insert or update on public.risk_acceptances
  for each row execute function public.risk_acceptances_apply();

-- A risk can only become "aceito" through an approved acceptance.
create or replace function public.vendor_risks_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'aceito' and (tg_op = 'INSERT' or old.status <> 'aceito')
     and auth.uid() is not null
     and coalesce(current_setting('app.acceptance_ok', true), 'off') <> 'on' then
    raise exception 'Risco só fica "aceito" com aceite formal aprovado por outra pessoa';
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger vendor_risks_guard
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_guard();

-- ---------------------------------------------------------------------
-- 5. Audit triggers for the new tables
-- ---------------------------------------------------------------------
create trigger vendor_risks_audit
  after insert or update or delete on public.vendor_risks
  for each row execute function public.audit_row_change();

create trigger risk_acceptances_audit
  after insert or update or delete on public.risk_acceptances
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------
alter table public.vendor_risks     enable row level security;
alter table public.risk_acceptances enable row level security;
alter table public.vendor_risks     force row level security;
alter table public.risk_acceptances force row level security;

-- Risks of demo vendors are public (portfolio demo); staff with MFA see all.
create policy vendor_risks_select_demo on public.vendor_risks
  for select to anon, authenticated
  using (exists (select 1 from public.vendors v where v.id = vendor_id and v.is_demo));

create policy vendor_risks_select_staff on public.vendor_risks
  for select to authenticated
  using ((select public.is_staff()));

create policy vendor_risks_insert_staff on public.vendor_risks
  for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()));

create policy vendor_risks_update_staff on public.vendor_risks
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy vendor_risks_delete_admin on public.vendor_risks
  for delete to authenticated
  using ((select public.is_admin()));

-- Acceptances: staff only, never deleted from the app.
create policy risk_acceptances_select_staff on public.risk_acceptances
  for select to authenticated
  using ((select public.is_staff()));

create policy risk_acceptances_insert_staff on public.risk_acceptances
  for insert to authenticated
  with check ((select public.is_staff()));

create policy risk_acceptances_update_staff on public.risk_acceptances
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- ---------------------------------------------------------------------
-- 7. Admin-only purge of demo data (every deleted row goes to audit_log)
-- ---------------------------------------------------------------------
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
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_demo_data() from public, anon;
grant execute on function public.purge_demo_data() to authenticated;

-- ---------------------------------------------------------------------
-- 8. Grants (explicit; auto-grant is off)
-- ---------------------------------------------------------------------
revoke all on public.vendor_risks, public.risk_acceptances from anon, authenticated;

grant select                         on public.vendor_risks     to anon;
grant select, insert, update, delete on public.vendor_risks     to authenticated;
grant select, insert, update         on public.risk_acceptances to authenticated;

commit;
