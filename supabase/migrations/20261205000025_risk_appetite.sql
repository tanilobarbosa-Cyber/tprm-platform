-- =====================================================================
-- TPRM Platform - Migration 025: risk appetite per category
--
--   Appetite is a board decision (ISO 31000 "context"), not a system
--   default. Here:
--
--   * risk categories of the core are IT risk only (TPCRM scope):
--     seguranca, privacidade, continuidade, concentracao, regulatorio.
--     "financeiro" and "reputacao" no longer accept NEW risks; existing
--     ones stay as they are (history is never rewritten)
--   * risk_appetite: one row per version. Only the CISO proposes a
--     maximum residual per category with a rationale; only the
--     committee approves, and never the person who proposed
--     (segregation of duties). The admin is a technical role and
--     never proposes or approves business risk. Nothing is edited or deleted
--   * acceptance above appetite: the committee level is added to the
--     approval matrix and validity is at most 3 months; the request
--     records "above_appetite" for the audit trail
--   * each version has an appetite STATEMENT in plain words, a review
--     date (12 months after approval, flagged when overdue) and its
--     validity period (decided_at to superseded_at)
--   * a new appetite that is lower than an open acceptance without the
--     committee level invalidates that acceptance (risk back to review)
--   * risk_register shows the appetite and "above appetite"
--
--   Initial values are SYNTHETIC demo values, inserted by this migration
--   (SQL Editor path) and marked as such. Change them in the app through
--   the proposal + committee approval flow.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 021 (independent
-- of 022 to 024, which touch questionnaires only).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Categories of the core register
-- ---------------------------------------------------------------------
create or replace function public.vendor_risks_category_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category in ('financeiro', 'reputacao')
     and (tg_op = 'INSERT' or new.category is distinct from old.category) then
    raise exception 'Categoria fora do escopo do registro de riscos de TI (financeiro e reputação não recebem risco novo)';
  end if;
  return new;
end;
$$;

create trigger vendor_risks_category_scope
  before insert or update of category on public.vendor_risks
  for each row execute function public.vendor_risks_category_scope();

-- ---------------------------------------------------------------------
-- 2. Appetite versions
-- ---------------------------------------------------------------------
create table public.risk_appetite (
  id            uuid primary key default gen_random_uuid(),
  category      text not null check (category in ('seguranca', 'privacidade', 'continuidade', 'concentracao', 'regulatorio')),
  max_residual  smallint not null check (max_residual between 1 and 25),
  statement     text not null check (char_length(btrim(statement)) between 10 and 1000),
  next_review_at date,
  superseded_at timestamptz,
  rationale     text not null check (char_length(btrim(rationale)) between 10 and 1000),
  status        text not null check (status in ('proposto', 'vigente', 'substituido', 'recusado')),
  proposed_by   uuid references auth.users (id) on delete restrict,
  proposed_at   timestamptz not null default now(),
  decided_by    uuid references auth.users (id) on delete restrict,
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  constraint risk_appetite_sod check (decided_by is null or proposed_by is null or decided_by <> proposed_by)
);

create unique index risk_appetite_one_current on public.risk_appetite (category) where status = 'vigente';
create unique index risk_appetite_one_proposal on public.risk_appetite (category) where status = 'proposto';

create trigger risk_appetite_audit
  after insert or update or delete on public.risk_appetite
  for each row execute function public.audit_row_change();

-- Rows change only through the functions below (or the SQL Editor).
create or replace function public.risk_appetite_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Apetite de risco não é apagado: proponha um novo valor';
  end if;
  if tg_op = 'UPDATE' then
    if new.category <> old.category or new.max_residual <> old.max_residual or new.rationale <> old.rationale
       or new.statement <> old.statement
       or new.proposed_by is distinct from old.proposed_by or new.proposed_at <> old.proposed_at then
      raise exception 'Apetite de risco não é editado: proponha um novo valor';
    end if;
    if old.status in ('substituido', 'recusado') then
      raise exception 'Esta versão do apetite já foi encerrada';
    end if;
  end if;
  return new;
end;
$$;

create trigger risk_appetite_guard
  before update or delete on public.risk_appetite
  for each row execute function public.risk_appetite_guard();

alter table public.risk_appetite enable row level security;
alter table public.risk_appetite force row level security;
create policy risk_appetite_select_member on public.risk_appetite
  for select to authenticated using ((select public.is_member()));
revoke all on public.risk_appetite from anon, authenticated;
grant select on public.risk_appetite to authenticated;

-- Current appetite of a category (null = no appetite defined).
create or replace function public.appetite_for(p_category text)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select max_residual from public.risk_appetite where category = p_category and status = 'vigente';
$$;

revoke all on function public.appetite_for(text) from public, anon;
grant execute on function public.appetite_for(text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Propose (CISO only) and decide (committee only, not the proposer)
-- ---------------------------------------------------------------------
create or replace function public.propose_risk_appetite(p_category text, p_max smallint, p_statement text, p_rationale text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not (public.has_mfa() and public.app_role() = 'ciso') then
    raise exception 'Só o CISO propõe o apetite de risco (admin é papel técnico)';
  end if;
  if exists (select 1 from public.risk_appetite where category = p_category and status = 'proposto') then
    raise exception 'Já existe proposta pendente para esta categoria';
  end if;
  insert into public.risk_appetite (category, max_residual, statement, rationale, status, proposed_by)
  values (p_category, p_max, btrim(coalesce(p_statement, '')), btrim(coalesce(p_rationale, '')), 'proposto', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.propose_risk_appetite(text, smallint, text, text) from public, anon;
grant execute on function public.propose_risk_appetite(text, smallint, text, text) to authenticated;

create or replace function public.decide_risk_appetite(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p    public.risk_appetite%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_r    record;
begin
  if not (public.has_mfa() and public.app_role() = 'committee') then
    raise exception 'Só o comitê aprova o apetite de risco';
  end if;
  select * into v_p from public.risk_appetite where id = p_id for update;
  if not found or v_p.status <> 'proposto' then
    raise exception 'Esta proposta de apetite não está pendente';
  end if;
  if v_p.proposed_by = auth.uid() then
    raise exception 'Segregação de funções: quem propôs o apetite não aprova';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para decidir o apetite';
  end if;

  if not p_approve then
    update public.risk_appetite set status = 'recusado', decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
     where id = p_id;
    return;
  end if;

  update public.risk_appetite set status = 'substituido', superseded_at = now() where category = v_p.category and status = 'vigente';
  update public.risk_appetite set status = 'vigente', decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000),
         next_review_at = ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date
   where id = p_id;

  -- Lower appetite: open acceptances above it without the committee are void.
  for v_r in
    select distinct a.risk_id from public.risk_acceptances a
      join public.vendor_risks r on r.id = a.risk_id
     where r.category = v_p.category and r.residual_score > v_p.max_residual
       and a.status in ('pendente', 'aprovado') and not ('committee' = any (a.required_levels))
  loop
    perform public.close_risk_acceptances(v_r.risk_id, 'invalidado',
      format('Apetite de %s mudou para %s: aceite exige o comitê', v_p.category, v_p.max_residual));
    perform set_config('app.risk_review', 'on', true);
    update public.vendor_risks
       set status = 'aberto', response = 'tratar', next_review_at = (now() at time zone 'America/Sao_Paulo')::date
     where id = v_r.risk_id and status = 'aceito';
    perform set_config('app.risk_review', 'off', true);
  end loop;
end;
$$;

revoke all on function public.decide_risk_appetite(uuid, boolean, text) from public, anon;
grant execute on function public.decide_risk_appetite(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Approval matrix: above appetite needs the committee (max 3 months)
-- ---------------------------------------------------------------------
alter table public.risk_acceptances add column above_appetite boolean not null default false;

create or replace function public.risk_acceptances_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_risk     public.vendor_risks%rowtype;
  v_crit     boolean;
  v_months   int;
  v_appetite smallint;
begin
  -- Internal status changes made by the approval flow.
  if tg_op = 'UPDATE' and coalesce(current_setting('app.approval_flow', true), 'off') = 'on' then
    if new.risk_id <> old.risk_id or new.justification <> old.justification
       or new.valid_until <> old.valid_until or new.required_levels <> old.required_levels
       or new.above_appetite <> old.above_appetite then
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
  v_crit := coalesce(v_crit, false);
  v_appetite := public.appetite_for(v_risk.category);
  new.above_appetite := v_appetite is not null and v_risk.residual_score > v_appetite;

  if v_risk.residual_score >= 20 or v_crit or new.above_appetite then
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

revoke all on function public.risk_acceptances_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Register shows appetite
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
       l.closed_at       as last_closed_acceptance_at,
       ap.max_residual   as appetite,
       (ap.max_residual is not null and r.residual_score > ap.max_residual) as above_appetite
  from public.vendor_risks r
  left join public.vendors v on v.id = r.vendor_id
  left join public.risk_appetite ap on ap.category = r.category and ap.status = 'vigente'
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
-- 6. Initial SYNTHETIC appetite (demo values; change via the app flow)
-- ---------------------------------------------------------------------
insert into public.risk_appetite (category, max_residual, statement, rationale, status, decided_at, decision_note, next_review_at) values
  ('seguranca',    9,  'Aceitamos risco de segurança até moderado; alto ou crítico só com tratamento ou aceite do comitê.',
   'Valor inicial sintético de demonstração', 'vigente', now(), 'Carga inicial da migração 025', (current_date + interval '12 months')::date),
  ('privacidade',  6,  'Baixa tolerância: risco ao titular de dados acima de baixo exige tratamento ou o comitê.',
   'Valor inicial sintético de demonstração', 'vigente', now(), 'Carga inicial da migração 025', (current_date + interval '12 months')::date),
  ('continuidade', 12, 'Aceitamos interrupção de serviço de TI até 12 com plano de contingência.',
   'Valor inicial sintético de demonstração', 'vigente', now(), 'Carga inicial da migração 025', (current_date + interval '12 months')::date),
  ('concentracao', 12, 'Aceitamos dependência de um fornecedor até 12 desde que exista plano de saída.',
   'Valor inicial sintético de demonstração', 'vigente', now(), 'Carga inicial da migração 025', (current_date + interval '12 months')::date),
  ('regulatorio',  6,  'Baixa tolerância a descumprimento de lei ou regulação.',
   'Valor inicial sintético de demonstração', 'vigente', now(), 'Carga inicial da migração 025', (current_date + interval '12 months')::date);

commit;
