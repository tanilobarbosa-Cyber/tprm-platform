-- =====================================================================
-- TPRM Platform - Migration 021: risk acceptance that really expires
--
--   Until now an acceptance had a validity date that nothing enforced:
--   the risk stayed "aceito" forever. This migration closes the gaps an
--   auditor would point out, on the risk core (migration 020), so it
--   works for every source (TPRM now, privacy later):
--
--   * new acceptance statuses: "vencido" (validity passed) and
--     "invalidado" (the risk got worse after the request or approval)
--   * expire_risk_acceptances(): approved acceptances past validity
--     become "vencido" and the risk goes back to "aberto" for review
--     today; pending requests past validity also become "vencido".
--     Runs daily with pg_cron (06:00 America/Sao_Paulo = 09:00 UTC) and
--     once at the end of this migration
--   * a signature is refused when the requested validity already passed
--   * residual risk goes UP, or the vendor becomes critical (needs the
--     committee): the pending/approved acceptance is invalidated and an
--     accepted risk goes back to "aberto"
--   * rejecting a signature requires a reason (min. 10 characters)
--   * people who requested, decided or signed an acceptance, created a
--     risk or own one cannot be deleted (FK RESTRICT): deactivate them
--   * setting a vendor's business owner for the first time requires a
--     reason, unless it is the area manager (automatic rule)
--   * risk_register shows the current acceptance and its validity
--
-- BEFORE RUNNING: Supabase > Database > Extensions > search "pg_cron" >
-- enable it. Without pg_cron the migration still runs (the daily job is
-- skipped with a NOTICE) and the screens still flag expired acceptances.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 020.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. New statuses and their trail
-- ---------------------------------------------------------------------
alter table public.risk_acceptances drop constraint risk_acceptances_status_check;
alter table public.risk_acceptances add constraint risk_acceptances_status_check
  check (status in ('pendente', 'aprovado', 'rejeitado', 'vencido', 'invalidado'));

alter table public.risk_acceptances
  add column closed_at     timestamptz,
  add column closed_reason text check (char_length(closed_reason) <= 300);

create index risk_acceptances_valid_idx on public.risk_acceptances (valid_until) where status in ('pendente', 'aprovado');

-- ---------------------------------------------------------------------
-- 2. Nobody who left a mark on an acceptance or a risk can be deleted
-- ---------------------------------------------------------------------
alter table public.risk_acceptances drop constraint risk_acceptances_requested_by_fkey;
alter table public.risk_acceptances add constraint risk_acceptances_requested_by_fkey
  foreign key (requested_by) references auth.users (id) on delete restrict;
alter table public.risk_acceptances drop constraint risk_acceptances_decided_by_fkey;
alter table public.risk_acceptances add constraint risk_acceptances_decided_by_fkey
  foreign key (decided_by) references auth.users (id) on delete restrict;
alter table public.acceptance_approvals drop constraint acceptance_approvals_approver_id_fkey;
alter table public.acceptance_approvals add constraint acceptance_approvals_approver_id_fkey
  foreign key (approver_id) references auth.users (id) on delete restrict;
alter table public.vendor_risks drop constraint vendor_risks_created_by_fkey;
alter table public.vendor_risks add constraint vendor_risks_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete restrict;
alter table public.vendor_risks drop constraint vendor_risks_risk_owner_id_fkey;
alter table public.vendor_risks add constraint vendor_risks_risk_owner_id_fkey
  foreign key (risk_owner_id) references auth.users (id) on delete restrict;

-- ---------------------------------------------------------------------
-- 3. Helper: close open acceptances of a risk (internal only)
-- ---------------------------------------------------------------------
create or replace function public.close_risk_acceptances(p_risk uuid, p_status text, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform set_config('app.approval_flow', 'on', true);
  update public.risk_acceptances
     set status = p_status, closed_at = now(), closed_reason = left(p_reason, 300)
   where risk_id = p_risk and status in ('pendente', 'aprovado');
  get diagnostics v_n = row_count;
  perform set_config('app.approval_flow', 'off', true);
  return v_n;
end;
$$;

revoke all on function public.close_risk_acceptances(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Daily expiry
-- ---------------------------------------------------------------------
create or replace function public.expire_risk_acceptances()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_acc   record;
  v_n     integer := 0;
begin
  -- Only the scheduler / SQL Editor (no logged-in user) or an admin.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Somente admin ou a rotina diária vence aceites';
  end if;

  for v_acc in
    select a.id, a.risk_id, a.status from public.risk_acceptances a
     where a.status in ('pendente', 'aprovado') and a.valid_until < v_today
     for update
  loop
    perform set_config('app.approval_flow', 'on', true);
    update public.risk_acceptances
       set status = 'vencido', closed_at = now(),
           closed_reason = case when v_acc.status = 'aprovado' then 'Validade do aceite terminou'
                                else 'Pedido não foi assinado dentro da validade' end
     where id = v_acc.id;
    perform set_config('app.approval_flow', 'off', true);

    if v_acc.status = 'aprovado' then
      perform set_config('app.risk_review', 'on', true);
      update public.vendor_risks
         set status = 'aberto', response = 'tratar', next_review_at = v_today
       where id = v_acc.risk_id and status = 'aceito';
      perform set_config('app.risk_review', 'off', true);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.expire_risk_acceptances() from public, anon;
grant execute on function public.expire_risk_acceptances() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Risk got worse: the acceptance no longer covers it
-- ---------------------------------------------------------------------
create or replace function public.vendor_risks_acceptance_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- residual_score is a generated column: not yet computed in a BEFORE trigger.
  v_new int := new.residual_likelihood * new.residual_impact;
  v_old int := old.residual_likelihood * old.residual_impact;
begin
  if v_new > v_old
     and exists (select 1 from public.risk_acceptances where risk_id = new.id and status in ('pendente', 'aprovado')) then
    perform public.close_risk_acceptances(new.id, 'invalidado',
      format('Residual subiu de %s para %s depois do pedido', v_old, v_new));
    if old.status = 'aceito' then
      new.status := 'aberto';
      new.response := 'tratar';
      new.next_review_at := (now() at time zone 'America/Sao_Paulo')::date;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.vendor_risks_acceptance_check() from public, anon, authenticated;

-- Name starts with "zz" so it fires after vendor_risks_review_guard (triggers
-- fire in name order) and the review date set here is kept.
create trigger vendor_risks_zz_acceptance_check
  before update of residual_likelihood, residual_impact on public.vendor_risks
  for each row execute function public.vendor_risks_acceptance_check();

-- Vendor became critical: acceptances without the committee level are void.
create or replace function public.vendors_critical_acceptance_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r record;
begin
  if new.is_critical and not old.is_critical then
    for v_r in
      select distinct a.risk_id from public.risk_acceptances a
        join public.vendor_risks r on r.id = a.risk_id
       where r.vendor_id = new.id and a.status in ('pendente', 'aprovado')
         and not ('committee' = any (a.required_levels))
    loop
      perform public.close_risk_acceptances(v_r.risk_id, 'invalidado',
        'Fornecedor passou a crítico: aceite exige o comitê');
      perform set_config('app.risk_review', 'on', true);
      update public.vendor_risks
         set status = 'aberto', response = 'tratar',
             next_review_at = (now() at time zone 'America/Sao_Paulo')::date
       where id = v_r.risk_id and status = 'aceito';
      perform set_config('app.risk_review', 'off', true);
    end loop;
  end if;
  return null;
end;
$$;

revoke all on function public.vendors_critical_acceptance_check() from public, anon, authenticated;

create trigger vendors_critical_acceptance_check
  after update of is_critical on public.vendors
  for each row execute function public.vendors_critical_acceptance_check();

-- ---------------------------------------------------------------------
-- 6. Signatures: validity and reason for rejection
-- ---------------------------------------------------------------------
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
    raise exception 'Este aceite já foi decidido, venceu ou foi invalidado';
  end if;
  if v_acc.valid_until < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Validade do aceite já passou: peça um novo aceite';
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
  if new.decision = 'rejeitado' and coalesce(char_length(btrim(new.note)), 0) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para rejeitar o aceite';
  end if;

  new.approver_id := auth.uid();
  new.decided_at := now();
  return new;
end;
$$;

revoke all on function public.acceptance_approvals_guard() from public, anon, authenticated;

-- Approver queue: expired requests are not offered.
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
    and a.valid_until >= (now() at time zone 'America/Sao_Paulo')::date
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

-- ---------------------------------------------------------------------
-- 7. First business owner needs a reason (unless it is the area manager)
-- ---------------------------------------------------------------------
create or replace function public.vendors_business_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req     public.vendor_requests%rowtype;
  v_manager uuid;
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
  if new.area_id is not null then
    select manager_id into v_manager from public.business_areas where id = new.area_id;
  end if;
  if new.business_owner_id is null and v_manager is not null then
    new.business_owner_id := v_manager;
  end if;

  if new.business_owner_id is not null
     and (tg_op = 'INSERT' or new.business_owner_id is distinct from old.business_owner_id)
     and not public.is_eligible_owner(new.business_owner_id) then
    raise exception 'Dono de negócio precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;

  if tg_op = 'UPDATE' and new.business_owner_id is distinct from old.business_owner_id
     and new.business_owner_id is not null
     and auth.uid() is not null
     and coalesce(current_setting('app.owner_transfer', true), 'off') <> 'on' then
    if old.business_owner_id is null then
      -- First owner: the area manager is the automatic rule; anyone else needs a reason.
      if new.business_owner_id is distinct from v_manager
         and (coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
              or new.owner_change_reason is not distinct from old.owner_change_reason) then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para definir o dono de negócio';
      end if;
    else
      if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
         or new.owner_change_reason is not distinct from old.owner_change_reason then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono de negócio';
      end if;
    end if;
    new.owner_transferred_at := null;
  end if;

  return new;
end;
$$;

revoke all on function public.vendors_business_owner() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Register shows the current acceptance (latest pending or approved)
-- ---------------------------------------------------------------------
drop view if exists public.risk_register;
create view public.risk_register
with (security_invoker = true) as
select r.id,
       r.source,
       r.source_ref,
       r.vendor_id,
       v.name            as vendor_name,
       v.is_critical     as vendor_is_critical,
       r.title,
       r.category,
       r.inherent_score,
       r.residual_score,
       public.risk_level(r.residual_score) as residual_level,
       r.target_score,
       r.response,
       r.status,
       r.risk_owner_id,
       r.due_date,
       r.next_review_at,
       r.is_demo,
       r.created_at,
       r.updated_at,
       a.status          as acceptance_status,
       a.valid_until     as acceptance_valid_until,
       l.status          as last_closed_acceptance_status,
       l.closed_at       as last_closed_acceptance_at
  from public.vendor_risks r
  left join public.vendors v on v.id = r.vendor_id
  left join lateral (
    select x.status, x.valid_until from public.risk_acceptances x
     where x.risk_id = r.id and x.status in ('pendente', 'aprovado')
     order by x.created_at desc limit 1) a on true
  left join lateral (
    select x.status, x.closed_at from public.risk_acceptances x
     where x.risk_id = r.id and x.status in ('vencido', 'invalidado')
     order by x.closed_at desc nulls last limit 1) l on true;

revoke all on public.risk_register from public, anon, authenticated;
grant select on public.risk_register to authenticated;

-- ---------------------------------------------------------------------
-- 9. Run once now, then daily with pg_cron (if enabled)
-- ---------------------------------------------------------------------
select public.expire_risk_acceptances();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-risk-acceptances';
    perform cron.schedule('expire-risk-acceptances', '0 9 * * *', 'select public.expire_risk_acceptances()');
  else
    raise notice 'pg_cron não está ativo: ative em Database > Extensions e rode só a seção 9 de novo';
  end if;
end;
$$;

commit;
