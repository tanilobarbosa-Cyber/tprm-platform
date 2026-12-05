-- =====================================================================
-- TPRM Platform - Migration 008: findings generated from answers, with SLA
--
--   Market pattern (ServiceNow VRM, Prevalent, OneTrust, Archer):
--   a weak answer becomes a FINDING tied to the control; findings feed
--   the risk register; each finding has a due date set by an SLA.
--
--   * org_settings.sla_*: days to fix a finding, by severity. Admin only,
--     audited. Defaults: critico 15, alto 30, medio 90, baixo 180.
--   * findings: one per weak answer (rule) or typed by an analyst (manual).
--     The due date is computed from the SLA and is NOT editable from the
--     app: extending it goes through extend_finding(), with a reason.
--   * Rule v1 (runs when the analyst concludes the review of an assessment):
--       base by control weight: 4-5 -> alto, 3 -> medio, 1-2 -> baixo
--       vendor tier 1 -> one level up; tier 3 -> one level down
--       answer "parcial" -> one level down; "nao" -> as is
--       "sim" and "na" do not create findings.
--   * finding_risks: many findings can feed one risk (and vice versa).
--     promote_finding() creates the risk and the link in one step.
--
--   The vendor portal (anon) has NO access to findings.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 007.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. SLA by severity (days), in the single org_settings row
-- ---------------------------------------------------------------------
alter table public.org_settings
  add column if not exists sla_critico smallint not null default 15  check (sla_critico between 1 and 365),
  add column if not exists sla_alto    smallint not null default 30  check (sla_alto    between 1 and 365),
  add column if not exists sla_medio   smallint not null default 90  check (sla_medio   between 1 and 365),
  add column if not exists sla_baixo   smallint not null default 180 check (sla_baixo   between 1 and 365);

alter table public.org_settings
  add constraint org_settings_sla_order check (sla_critico <= sla_alto and sla_alto <= sla_medio and sla_medio <= sla_baixo);

grant update (sla_critico, sla_alto, sla_medio, sla_baixo) on public.org_settings to authenticated;

create or replace function public.finding_sla_days(p_severity text)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select case p_severity
           when 'critico' then s.sla_critico
           when 'alto'    then s.sla_alto
           when 'medio'   then s.sla_medio
           else s.sla_baixo
         end
  from public.org_settings s
  where s.id;
$$;

revoke all on function public.finding_sla_days(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. findings
-- ---------------------------------------------------------------------
create table public.findings (
  id                uuid primary key default gen_random_uuid(),
  vendor_id         uuid not null references public.vendors (id) on delete cascade,
  assessment_id     uuid references public.assessments (id) on delete set null,
  item_position     smallint,
  control_id        uuid references public.controls (id) on delete set null,
  control_code      text,
  title             text not null check (char_length(title) between 3 and 200),
  description       text check (char_length(description) <= 2000),
  answer            text check (answer in ('nao', 'parcial')),
  severity          text not null check (severity in ('critico', 'alto', 'medio', 'baixo')),
  severity_reason   text check (char_length(severity_reason) <= 500),
  origin            text not null default 'manual' check (origin in ('regra', 'manual')),
  rule_version      text,
  status            text not null default 'aberto' check (status in ('aberto', 'em_tratamento', 'encerrado')),
  owner_id          uuid references auth.users (id) on delete set null,
  due_date          date not null,
  due_extended      boolean not null default false,
  closure_note      text check (char_length(closure_note) <= 1000),
  closed_by         uuid references auth.users (id) on delete set null,
  closed_at         timestamptz,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint findings_rule_has_source check (origin = 'manual' or (assessment_id is not null and rule_version is not null))
);

-- Running the rule twice never duplicates a finding.
create unique index findings_one_per_answer on public.findings (assessment_id, item_position)
  where assessment_id is not null and item_position is not null;
create index findings_vendor_idx on public.findings (vendor_id, status);
create index findings_open_due_idx on public.findings (due_date) where status <> 'encerrado';

create trigger findings_set_updated_at
  before update on public.findings
  for each row execute function public.set_updated_at();

-- Due date from the SLA; severity change needs a reason and recomputes the
-- due date from the creation day; the due date only moves via extend_finding();
-- closing needs a note and records who and when.
create or replace function public.findings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  -- Fields that never change after creation.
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

  if new.status = 'encerrado' and old.status <> 'encerrado' then
    if coalesce(char_length(btrim(new.closure_note)), 0) < 10 then
      raise exception 'Informe como o achado foi corrigido (mínimo 10 caracteres)';
    end if;
    new.closed_by := auth.uid();
    new.closed_at := now();
  elsif new.status <> 'encerrado' and old.status = 'encerrado' then
    -- Reopened: keep the old note in the audit trail, clear the closure.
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

create trigger findings_guard
  before insert or update on public.findings
  for each row execute function public.findings_guard();

create trigger findings_audit
  after insert or update or delete on public.findings
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 3. finding_risks: link findings to risks of the same vendor
-- ---------------------------------------------------------------------
create table public.finding_risks (
  id          uuid primary key default gen_random_uuid(),
  finding_id  uuid not null references public.findings (id) on delete cascade,
  risk_id     uuid not null references public.vendor_risks (id) on delete cascade,
  linked_by   uuid default auth.uid() references auth.users (id) on delete set null,
  linked_at   timestamptz not null default now(),
  unique (finding_id, risk_id)
);

create index finding_risks_risk_idx on public.finding_risks (risk_id);

create or replace function public.finding_risks_same_vendor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select vendor_id from public.findings where id = new.finding_id)
     is distinct from (select vendor_id from public.vendor_risks where id = new.risk_id) then
    raise exception 'Achado e risco precisam ser do mesmo fornecedor';
  end if;
  new.linked_by := coalesce(auth.uid(), new.linked_by);
  new.linked_at := now();
  return new;
end;
$$;

revoke all on function public.finding_risks_same_vendor() from public, anon, authenticated;

create trigger finding_risks_same_vendor
  before insert or update on public.finding_risks
  for each row execute function public.finding_risks_same_vendor();

create trigger finding_risks_audit
  after insert or update or delete on public.finding_risks
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 4. Rule v1: answers -> findings (called when the review is concluded)
-- ---------------------------------------------------------------------
create or replace function public.generate_findings(p_assessment uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid;
  v_tier   smallint;
  v_count  integer;
begin
  select a.vendor_id, v.tier into v_vendor, v_tier
  from public.assessments a join public.vendors v on v.id = a.vendor_id
  where a.id = p_assessment;
  if v_vendor is null then
    return 0;
  end if;

  insert into public.findings
    (vendor_id, assessment_id, item_position, control_id, control_code, title, description,
     answer, severity, origin, rule_version)
  select v_vendor, ans.assessment_id, ans.position, it.control_id, it.code,
         left(it.code || ' · ' || it.title, 200),
         left(
           'Resposta "' || case ans.answer when 'nao' then 'Não' else 'Parcial' end || '" para: ' || it.question
           || coalesce(E'\nComentário do fornecedor: ' || nullif(btrim(ans.comment), ''), '')
           || E'\nReferências: ' || array_to_string(it.refs, ', '),
           2000),
         ans.answer,
         (array['baixo', 'medio', 'alto', 'critico'])[
           greatest(1, least(4,
             case when it.weight >= 4 then 3 when it.weight = 3 then 2 else 1 end
             + case v_tier when 1 then 1 when 3 then -1 else 0 end
             - case ans.answer when 'parcial' then 1 else 0 end))],
         'regra', 'v1'
  from public.assessment_answers ans
  join public.assessments a on a.id = ans.assessment_id
  join public.questionnaire_items it
    on it.questionnaire_id = a.questionnaire_id and it.position = ans.position
  where ans.assessment_id = p_assessment
    and ans.answer in ('nao', 'parcial')
  on conflict (assessment_id, item_position) where assessment_id is not null and item_position is not null
  do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.generate_findings(uuid) from public, anon, authenticated;

-- Same review flow as 006; "concluir" now runs the rule in the same transaction.
create or replace function public.review_assessment(p_assessment uuid, p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if p_step = 'iniciar' then
    update public.assessments set status = 'em_revisao', token_hash = null, token_expires_at = null
     where id = p_assessment and status = 'respondido';
  elsif p_step = 'concluir' then
    update public.assessments set status = 'concluido', closed_at = now()
     where id = p_assessment and status = 'em_revisao';
    if found then
      perform public.generate_findings(p_assessment);
      return;
    end if;
  elsif p_step = 'devolver' then
    update public.assessments set status = 'em_andamento', submitted_at = null
     where id = p_assessment and status in ('respondido', 'em_revisao');
  else
    raise exception 'Passo de revisão inválido';
  end if;
  if not found then
    raise exception 'Esta avaliação não está no status certo para este passo';
  end if;
end;
$$;

revoke all on function public.review_assessment(uuid, text) from public, anon;
grant execute on function public.review_assessment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Extend a due date (reason required, audited through the row trigger)
-- ---------------------------------------------------------------------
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
  select due_date into v_old from public.findings where id = p_finding and status <> 'encerrado';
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

revoke all on function public.extend_finding(uuid, date, text) from public, anon;
grant execute on function public.extend_finding(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Promote a finding to a new risk (risk + link in one transaction).
--    SECURITY INVOKER: the caller's RLS and the risk triggers apply.
-- ---------------------------------------------------------------------
create or replace function public.promote_finding(p_finding uuid, p_category text, p_likelihood int, p_impact int)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_f    public.findings%rowtype;
  v_risk uuid;
begin
  select * into v_f from public.findings where id = p_finding;
  if v_f.id is null then
    raise exception 'Achado não encontrado';
  end if;
  insert into public.vendor_risks
    (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
     existing_controls, due_date, created_by)
  values
    (v_f.vendor_id, left('Achado: ' || v_f.title, 200), p_category,
     p_likelihood, p_impact, p_likelihood, p_impact,
     'Residual igual ao inerente até a correção do achado.', v_f.due_date, auth.uid())
  returning id into v_risk;
  insert into public.finding_risks (finding_id, risk_id) values (p_finding, v_risk);
  return v_risk;
end;
$$;

revoke all on function public.promote_finding(uuid, text, int, int) from public, anon;
grant execute on function public.promote_finding(uuid, text, int, int) to authenticated;

-- ---------------------------------------------------------------------
-- 7. RLS and grants (portal/anon: nothing)
-- ---------------------------------------------------------------------
alter table public.findings      enable row level security;
alter table public.finding_risks enable row level security;
alter table public.findings      force row level security;
alter table public.finding_risks force row level security;

create policy findings_select_member on public.findings
  for select to authenticated using ((select public.is_member()));
create policy findings_insert_staff on public.findings
  for insert to authenticated with check ((select public.is_staff()));
create policy findings_update_staff on public.findings
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy finding_risks_select_member on public.finding_risks
  for select to authenticated using ((select public.is_member()));
create policy finding_risks_insert_staff on public.finding_risks
  for insert to authenticated with check ((select public.is_staff()));
create policy finding_risks_delete_staff on public.finding_risks
  for delete to authenticated using ((select public.is_staff()));

revoke all on public.findings, public.finding_risks from anon, authenticated;
grant select on public.findings, public.finding_risks to authenticated;
-- Manual findings: origin, due date and rule fields are not insertable.
grant insert (vendor_id, control_id, control_code, title, description, severity, owner_id) on public.findings to authenticated;
-- No direct update of due_date, origin or closure metadata.
grant update (title, description, severity, severity_reason, status, owner_id, closure_note) on public.findings to authenticated;
grant insert (finding_id, risk_id), delete on public.finding_risks to authenticated;

commit;
