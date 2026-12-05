-- =====================================================================
-- TPRM Platform - Migration 009: action plans, target risk, risk review
--
--   Market pattern (ServiceNow VRM, Archer, OneTrust): remediation tasks
--   with owner and due date, validated by someone else; risk assessed in
--   stages (inherent -> residual -> TARGET); periodic risk review.
--
--   * remediation_actions: action plan for a finding and/or a risk.
--       aberta -> em_andamento -> aguardando_validacao -> concluida
--       (validation rejected -> back to em_andamento; cancelada with reason)
--     Who validates can be neither who sent the evidence nor the owner.
--     The due date cannot pass the finding's SLA date and never changes.
--   * findings: closing ("encerrado") now needs at least one action
--     validated by another person and no action still open; a false
--     positive is "descartado", by someone other than who created it.
--   * vendor_risks: target likelihood/impact/date (target <= inherent),
--     next_review_at by residual level (critico 3 months, alto 6,
--     medio 12, baixo 24) and review_risk(): new residual + target + note,
--     in one audited step. next_review_at only moves through review_risk().
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 008.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. remediation_actions
-- ---------------------------------------------------------------------
create table public.remediation_actions (
  id               uuid primary key default gen_random_uuid(),
  vendor_id        uuid not null references public.vendors (id) on delete cascade,
  finding_id       uuid references public.findings (id) on delete cascade,
  risk_id          uuid references public.vendor_risks (id) on delete cascade,
  title            text not null check (char_length(title) between 3 and 200),
  owner_party      text not null default 'fornecedor' check (owner_party in ('interno', 'fornecedor')),
  owner_id         uuid references auth.users (id) on delete set null,
  due_date         date not null,
  status           text not null default 'aberta'
    check (status in ('aberta', 'em_andamento', 'aguardando_validacao', 'concluida', 'cancelada')),
  evidence_note    text check (char_length(evidence_note) <= 2000),
  submitted_by     uuid references auth.users (id) on delete set null,
  submitted_at     timestamptz,
  validation_note  text check (char_length(validation_note) <= 1000),
  validated_by     uuid references auth.users (id) on delete set null,
  validated_at     timestamptz,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint remediation_actions_target check (finding_id is not null or risk_id is not null)
);

create index remediation_actions_vendor_idx on public.remediation_actions (vendor_id, status);
create index remediation_actions_finding_idx on public.remediation_actions (finding_id);
create index remediation_actions_risk_idx on public.remediation_actions (risk_id);

create trigger remediation_actions_set_updated_at
  before update on public.remediation_actions
  for each row execute function public.set_updated_at();

create or replace function public.remediation_actions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_f_vendor  uuid;
  v_f_due     date;
  v_f_status  text;
  v_r_vendor  uuid;
  v_r_due     date;
  v_today     date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if tg_op = 'INSERT' then
    if new.finding_id is not null then
      select vendor_id, due_date, status into v_f_vendor, v_f_due, v_f_status from public.findings where id = new.finding_id;
      if v_f_status in ('encerrado', 'descartado') then
        raise exception 'Achado já encerrado não recebe nova ação';
      end if;
    end if;
    if new.risk_id is not null then
      select vendor_id, due_date into v_r_vendor, v_r_due from public.vendor_risks where id = new.risk_id;
    end if;
    if v_f_vendor is not null and v_r_vendor is not null and v_f_vendor <> v_r_vendor then
      raise exception 'Achado e risco da ação precisam ser do mesmo fornecedor';
    end if;
    new.vendor_id := coalesce(v_f_vendor, v_r_vendor);
    if new.vendor_id is null then
      raise exception 'Ação precisa de um achado ou risco existente';
    end if;
    new.due_date := coalesce(new.due_date, v_f_due, v_r_due);
    if new.due_date is null then
      raise exception 'Informe o prazo da ação';
    end if;
    if v_uid is not null and new.due_date < v_today then
      raise exception 'Prazo da ação não pode estar no passado';
    end if;
    if v_f_due is not null and new.due_date > v_f_due then
      raise exception 'Prazo da ação não pode passar do prazo (SLA) do achado: %', to_char(v_f_due, 'DD/MM/YYYY');
    end if;
    new.status := 'aberta';
    new.created_by := coalesce(v_uid, new.created_by);
    new.submitted_by := null; new.submitted_at := null;
    new.validated_by := null; new.validated_at := null;
    return new;
  end if;

  -- Never change after creation.
  new.vendor_id  := old.vendor_id;
  new.finding_id := old.finding_id;
  new.risk_id    := old.risk_id;
  new.due_date   := old.due_date;
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if v_uid is null then
    return new; -- SQL Editor (trusted admin path, still audited)
  end if;

  if not public.is_staff()
     and (new.owner_id is distinct from old.owner_id
          or new.title is distinct from old.title
          or new.validation_note is distinct from old.validation_note) then
    raise exception 'Só analista ou admin muda responsável, título ou parecer da ação';
  end if;

  if new.status is distinct from old.status then
    if old.status in ('concluida', 'cancelada') then
      raise exception 'Ação concluída ou cancelada não muda mais; crie outra ação';
    elsif new.status = 'em_andamento' and old.status = 'aberta' then
      null;
    elsif new.status = 'aguardando_validacao' and old.status in ('aberta', 'em_andamento') then
      if coalesce(char_length(btrim(new.evidence_note)), 0) < 10 then
        raise exception 'Descreva a evidência da correção (mínimo 10 caracteres)';
      end if;
      new.submitted_by := v_uid;
      new.submitted_at := now();
    elsif new.status = 'concluida' and old.status = 'aguardando_validacao' then
      if not public.is_staff() then
        raise exception 'Só analista ou admin valida a ação';
      end if;
      if v_uid = old.submitted_by or v_uid = old.owner_id then
        raise exception 'Segregação de funções: quem enviou a evidência ou é dono da ação não pode validá-la';
      end if;
      new.validated_by := v_uid;
      new.validated_at := now();
    elsif new.status = 'em_andamento' and old.status = 'aguardando_validacao' then
      if not public.is_staff() or v_uid = old.submitted_by then
        raise exception 'Segregação de funções: só outro analista devolve a ação';
      end if;
      if coalesce(char_length(btrim(new.validation_note)), 0) < 10
         or new.validation_note is not distinct from old.validation_note then
        raise exception 'Informe o motivo da devolução (mínimo 10 caracteres)';
      end if;
    elsif new.status = 'cancelada' then
      if not public.is_staff() then
        raise exception 'Só analista ou admin cancela a ação';
      end if;
      if coalesce(char_length(btrim(new.validation_note)), 0) < 10
         or new.validation_note is not distinct from old.validation_note then
        raise exception 'Informe o motivo do cancelamento (mínimo 10 caracteres)';
      end if;
    else
      raise exception 'Mudança de status da ação não permitida';
    end if;
  end if;

  if new.status = old.status then
    new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
    new.validated_by := old.validated_by; new.validated_at := old.validated_at;
  end if;
  return new;
end;
$$;

revoke all on function public.remediation_actions_guard() from public, anon, authenticated;

create trigger remediation_actions_guard
  before insert or update on public.remediation_actions
  for each row execute function public.remediation_actions_guard();

create trigger remediation_actions_audit
  after insert or update or delete on public.remediation_actions
  for each row execute function public.audit_row_change();

-- A new action puts its open finding "em_tratamento".
create or replace function public.remediation_actions_touch_finding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.finding_id is not null then
    update public.findings set status = 'em_tratamento' where id = new.finding_id and status = 'aberto';
  end if;
  return null;
end;
$$;

revoke all on function public.remediation_actions_touch_finding() from public, anon, authenticated;

create trigger remediation_actions_touch_finding
  after insert on public.remediation_actions
  for each row execute function public.remediation_actions_touch_finding();

-- ---------------------------------------------------------------------
-- 2. findings: "descartado" (false positive) and closing with SoD
-- ---------------------------------------------------------------------
alter table public.findings drop constraint findings_status_check;
alter table public.findings add constraint findings_status_check
  check (status in ('aberto', 'em_tratamento', 'encerrado', 'descartado'));

drop index if exists public.findings_open_due_idx;
create index findings_open_due_idx on public.findings (due_date) where status not in ('encerrado', 'descartado');

create or replace function public.findings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_closed_old boolean;
  v_closed_new boolean;
begin
  if tg_op = 'INSERT' then
    if new.owner_id is null then
      select business_owner_id into new.owner_id from public.vendors where id = new.vendor_id;
    end if;
    new.due_date := (now() at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(new.severity);
    new.due_extended := false;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.status := 'aberto';
    new.closed_by := null;
    new.closed_at := null;
    return new;
  end if;

  new.vendor_id     := old.vendor_id;
  new.assessment_id := old.assessment_id;
  new.item_position := old.item_position;
  new.origin        := old.origin;
  new.rule_version  := old.rule_version;
  new.answer        := old.answer;
  new.created_by    := old.created_by;
  new.created_at    := old.created_at;

  if new.severity is distinct from old.severity then
    if coalesce(char_length(btrim(new.severity_reason)), 0) < 10
       or new.severity_reason is not distinct from old.severity_reason then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para mudar a severidade do achado';
    end if;
    if not old.due_extended then
      new.due_date := (old.created_at at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(new.severity);
    end if;
  end if;

  if new.due_date is distinct from old.due_date
     and new.severity is not distinct from old.severity
     and coalesce(current_setting('app.finding_extend', true), 'off') <> 'on' then
    raise exception 'Prazo do achado só muda por prorrogação com justificativa';
  end if;

  v_closed_old := old.status in ('encerrado', 'descartado');
  v_closed_new := new.status in ('encerrado', 'descartado');

  if v_closed_new and new.status is distinct from old.status then
    if coalesce(char_length(btrim(new.closure_note)), 0) < 10 then
      raise exception 'Informe como o achado foi corrigido ou por que foi descartado (mínimo 10 caracteres)';
    end if;
    if auth.uid() is not null then
      if new.status = 'encerrado' then
        if not exists (select 1 from public.remediation_actions a where a.finding_id = old.id and a.status = 'concluida')
           or exists (select 1 from public.remediation_actions a
                      where a.finding_id = old.id and a.status in ('aberta', 'em_andamento', 'aguardando_validacao')) then
          raise exception 'Achado só encerra com ação validada por outra pessoa e nenhuma ação em aberto';
        end if;
      elsif auth.uid() = old.created_by then
        raise exception 'Segregação de funções: quem registrou o achado não pode descartá-lo';
      end if;
    end if;
    new.closed_by := auth.uid();
    new.closed_at := now();
  elsif not v_closed_new and v_closed_old then
    new.closed_by := null;
    new.closed_at := null;
  else
    new.closed_by := old.closed_by;
    new.closed_at := old.closed_at;
  end if;
  return new;
end;
$$;

revoke all on function public.findings_guard() from public, anon, authenticated;

create or replace function public.extend_finding(p_finding uuid, p_due date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old date;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode prorrogar';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Informe o motivo da prorrogação (mínimo 10 caracteres)';
  end if;
  select due_date into v_old from public.findings where id = p_finding and status not in ('encerrado', 'descartado');
  if v_old is null then
    raise exception 'Este achado não pode ser prorrogado';
  end if;
  if p_due is null or p_due <= v_old or p_due > v_old + 180 then
    raise exception 'Novo prazo deve ser depois do atual e no máximo 180 dias além dele';
  end if;
  perform set_config('app.finding_extend', 'on', true);
  update public.findings
     set due_date = p_due, due_extended = true,
         description = left(coalesce(description, '') || E'\n[Prorrogado de ' || to_char(v_old, 'DD/MM/YYYY')
                            || ' para ' || to_char(p_due, 'DD/MM/YYYY') || ': ' || btrim(p_reason) || ']', 2000)
   where id = p_finding;
  perform set_config('app.finding_extend', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. vendor_risks: target risk and periodic review
-- ---------------------------------------------------------------------
alter table public.vendor_risks
  add column target_likelihood smallint check (target_likelihood between 1 and 5),
  add column target_impact     smallint check (target_impact between 1 and 5),
  add column target_score      smallint generated always as (target_likelihood * target_impact) stored,
  add column target_date       date,
  add column next_review_at    date,
  add column last_reviewed_at  timestamptz,
  add column last_reviewed_by  uuid references auth.users (id) on delete set null,
  add column last_review_note  text check (char_length(last_review_note) <= 1000),
  add constraint vendor_risks_target_le_inherent check (
    (target_likelihood is null and target_impact is null)
    or (target_likelihood <= likelihood and target_impact <= impact)
  );

create or replace function public.risk_review_months(p_score int)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when p_score >= 20 then 3 when p_score >= 10 then 6 when p_score >= 5 then 12 else 24 end;
$$;

revoke all on function public.risk_review_months(int) from public, anon;
grant execute on function public.risk_review_months(int) to authenticated;

-- New risk: first review date from the residual level. Afterwards the
-- date and review fields only move through review_risk().
create or replace function public.vendor_risks_review_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.next_review_at := (now() at time zone 'America/Sao_Paulo')::date
                          + make_interval(months => public.risk_review_months(new.residual_likelihood * new.residual_impact));
    new.last_reviewed_at := null;
    new.last_reviewed_by := null;
    new.last_review_note := null;
    return new;
  end if;
  if auth.uid() is not null and coalesce(current_setting('app.risk_review', true), 'off') <> 'on' then
    new.next_review_at   := old.next_review_at;
    new.last_reviewed_at := old.last_reviewed_at;
    new.last_reviewed_by := old.last_reviewed_by;
    new.last_review_note := old.last_review_note;
  end if;
  return new;
end;
$$;

revoke all on function public.vendor_risks_review_guard() from public, anon, authenticated;

create trigger vendor_risks_review_guard
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_review_guard();

update public.vendor_risks
   set next_review_at = (created_at at time zone 'America/Sao_Paulo')::date
                        + make_interval(months => public.risk_review_months(residual_likelihood * residual_impact))
 where next_review_at is null;

create or replace function public.review_risk(
  p_risk uuid, p_res_likelihood int, p_res_impact int,
  p_tgt_likelihood int, p_tgt_impact int, p_tgt_date date, p_note text)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next date;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin revisa o risco';
  end if;
  if coalesce(char_length(btrim(p_note)), 0) < 10 then
    raise exception 'Informe o que mudou na revisão (mínimo 10 caracteres)';
  end if;
  if (p_tgt_likelihood is null) <> (p_tgt_impact is null) then
    raise exception 'Informe probabilidade e impacto do risco alvo';
  end if;
  v_next := (now() at time zone 'America/Sao_Paulo')::date
            + make_interval(months => public.risk_review_months(p_res_likelihood * p_res_impact));
  perform set_config('app.risk_review', 'on', true);
  update public.vendor_risks
     set residual_likelihood = p_res_likelihood,
         residual_impact     = p_res_impact,
         target_likelihood   = p_tgt_likelihood,
         target_impact       = p_tgt_impact,
         target_date         = p_tgt_date,
         next_review_at      = v_next,
         last_reviewed_at    = now(),
         last_reviewed_by    = auth.uid(),
         last_review_note    = left(btrim(p_note), 1000)
   where id = p_risk and status <> 'encerrado';
  if not found then
    perform set_config('app.risk_review', 'off', true);
    raise exception 'Este risco não pode ser revisado';
  end if;
  perform set_config('app.risk_review', 'off', true);
  return v_next;
end;
$$;

revoke all on function public.review_risk(uuid, int, int, int, int, date, text) from public, anon;
grant execute on function public.review_risk(uuid, int, int, int, int, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. RLS and grants (portal/anon: nothing)
-- ---------------------------------------------------------------------
alter table public.remediation_actions enable row level security;
alter table public.remediation_actions force row level security;

create policy remediation_actions_select_member on public.remediation_actions
  for select to authenticated using ((select public.is_member()));
create policy remediation_actions_insert_staff on public.remediation_actions
  for insert to authenticated with check ((select public.is_staff()));
-- Staff, or the internal owner of the action (to send evidence).
create policy remediation_actions_update_staff_or_owner on public.remediation_actions
  for update to authenticated
  using ((select public.is_staff()) or (owner_id = (select auth.uid()) and (select public.is_member())))
  with check ((select public.is_staff()) or (owner_id = (select auth.uid()) and (select public.is_member())));

revoke all on public.remediation_actions from anon, authenticated;
grant select on public.remediation_actions to authenticated;
grant insert (finding_id, risk_id, title, owner_party, owner_id, due_date) on public.remediation_actions to authenticated;
grant update (title, owner_id, status, evidence_note, validation_note) on public.remediation_actions to authenticated;

commit;
