-- =====================================================================
-- TPRM Platform - Migration 031: controles obrigatórios da empresa
-- (guardrails, I2d rev. 3, SPEC 5.1g)
--
--   * Um controle obrigatório é uma MARCA num controle da biblioteca:
--     herda pergunta, evidência e mapeamentos (ISO, NIST, LGPD...).
--   * Filtros: tipo de solução, tier, "trata dado pessoal" e "só com
--     integração entre sistemas" (migração 030). Vazio = todos.
--   * Dois efeitos: 'eliminatorio' (não aprova) e 'exige_aceite' (só
--     aprova com aceite de risco vigente, pelo fluxo das migrações 020,
--     021 e 025).
--   * Quem propõe não aprova; aprova CISO ou comitê; admin técnico não.
--     A lista pode ser vazia, registrada como decisão.
--   * O questionário grava a marca no item (foto da lista): mudar a lista
--     não altera avaliação em andamento, e quem já foi aprovado vira
--     LACUNA (mandatory_gaps), nunca reprovação automática.
--   * "Atende": resposta Sim + evidência validada ("comprova") em Tier 1
--     e 2; em Tier 3 vale a declaração formal (decisão provisória 3).
--   Só dados sintéticos. Aditiva.
-- =====================================================================

create table public.mandatory_controls (
  id                 uuid primary key default gen_random_uuid(),
  control_id         uuid not null references public.controls (id) on delete restrict,
  solution_types     text[] check (solution_types <@ array['saas', 'api', 'conector', 'addon', 'arquivo',
                                                           'on_premise', 'servico', 'ia']),
  tiers              smallint[] check (tiers <@ array[1, 2, 3]::smallint[]),
  personal_data_only boolean not null default false,
  integration_only   boolean not null default false,
  effect             text not null check (effect in ('eliminatorio', 'exige_aceite')),
  rationale          text not null check (char_length(rationale) between 10 and 500),
  status             text not null default 'proposto'
                     check (status in ('proposto', 'aprovado', 'recusado', 'inativo')),
  proposed_by        uuid not null references auth.users (id),
  proposed_at        timestamptz not null default now(),
  decided_by         uuid references auth.users (id),
  decided_at         timestamptz,
  decision_note      text check (char_length(decision_note) <= 1000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint mandatory_controls_sod check (decided_by is null or decided_by <> proposed_by)
);

-- One live entry (proposed or approved) per library control.
create unique index mandatory_controls_one_live on public.mandatory_controls (control_id)
  where status in ('proposto', 'aprovado');

alter table public.mandatory_controls enable row level security;
alter table public.mandatory_controls force row level security;
create policy mandatory_controls_select on public.mandatory_controls
  for select to authenticated using ((select public.is_member()));
-- No insert/update/delete policy: only the functions below write.
revoke all on public.mandatory_controls from anon, authenticated;
grant select on public.mandatory_controls to authenticated;

create trigger mandatory_controls_audit after insert or update or delete on public.mandatory_controls
  for each row execute function public.audit_row_change();
create trigger mandatory_controls_set_updated_at before update on public.mandatory_controls
  for each row execute function public.set_updated_at();
create trigger zz_block_visitor_writes before insert or update or delete on public.mandatory_controls
  for each statement execute function public.block_visitor_writes();

-- "No mandatory controls" is also a decision.
alter table public.org_settings
  add column mandatory_none_by   uuid references auth.users (id) on delete set null,
  add column mandatory_none_at   timestamptz,
  add column mandatory_none_note text check (char_length(mandatory_none_note) <= 1000);

-- Snapshot on the questionnaire item.
alter table public.questionnaire_items
  add column mandatory_effect text check (mandatory_effect in ('eliminatorio', 'exige_aceite'));

-- ---------------------------------------------------------------------
-- Applicability
-- ---------------------------------------------------------------------
create or replace function public.mandatory_applies(
  p_mc public.mandatory_controls, p_tier int, p_solution text, p_data_type text, p_integration text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_mc.solution_types is null or cardinality(p_mc.solution_types) = 0 or p_solution = any (p_mc.solution_types))
     and (p_mc.tiers is null or cardinality(p_mc.tiers) = 0 or p_tier is null or p_tier = any (p_mc.tiers))
     and (not p_mc.personal_data_only or p_data_type in ('pessoal', 'sensivel'))
     and (not p_mc.integration_only or p_integration = 'sim');
$$;

-- ---------------------------------------------------------------------
-- Propose / decide / deactivate / declare none
-- ---------------------------------------------------------------------
create or replace function public.propose_mandatory_control(
  p_control_code text, p_effect text, p_rationale text,
  p_solution_types text[] default null, p_tiers smallint[] default null,
  p_personal_data_only boolean default false, p_integration_only boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_control uuid;
  v_id      uuid;
begin
  if not (public.has_mfa() and public.app_role() in ('analyst', 'ciso')) then
    raise exception 'Só analista ou CISO propõe controle obrigatório';
  end if;
  select id into v_control from public.controls where code = p_control_code and active;
  if v_control is null then
    raise exception 'Controle % não existe ou está inativo na biblioteca', p_control_code;
  end if;
  insert into public.mandatory_controls (control_id, solution_types, tiers, personal_data_only, integration_only,
                                         effect, rationale, proposed_by)
  values (v_control, nullif(p_solution_types, '{}'), nullif(p_tiers, '{}'), coalesce(p_personal_data_only, false),
          coalesce(p_integration_only, false), p_effect, btrim(p_rationale), auth.uid())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Este controle já está marcado como obrigatório ou tem proposta pendente';
end;
$$;

create or replace function public.decide_mandatory_control(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m    public.mandatory_controls%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê aprova controle obrigatório';
  end if;
  select * into v_m from public.mandatory_controls where id = p_id for update;
  if not found or v_m.status <> 'proposto' then
    raise exception 'Esta proposta não está pendente';
  end if;
  if v_m.proposed_by = auth.uid() then
    raise exception 'Segregação de funções: quem propôs não aprova';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.mandatory_controls
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
   where id = p_id;
  if p_approve then
    update public.org_settings set mandatory_none_by = null, mandatory_none_at = null, mandatory_none_note = null;
  end if;
end;
$$;

create or replace function public.deactivate_mandatory_control(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê retira controle obrigatório';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.mandatory_controls
     set status = 'inativo', decision_note = left(v_note, 1000), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'aprovado' and proposed_by <> auth.uid();
  if not found then
    raise exception 'Controle obrigatório não encontrado, não aprovado, ou foi você quem propôs';
  end if;
end;
$$;

create or replace function public.declare_no_mandatory_controls(p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê registra a decisão';
  end if;
  if exists (select 1 from public.mandatory_controls where status = 'aprovado') then
    raise exception 'Há controles obrigatórios aprovados; retire-os antes';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.org_settings
     set mandatory_none_by = auth.uid(), mandatory_none_at = now(), mandatory_none_note = left(v_note, 1000);
end;
$$;

revoke all on function public.propose_mandatory_control(text, text, text, text[], smallint[], boolean, boolean) from public, anon;
revoke all on function public.decide_mandatory_control(uuid, boolean, text) from public, anon;
revoke all on function public.deactivate_mandatory_control(uuid, text) from public, anon;
revoke all on function public.declare_no_mandatory_controls(text) from public, anon;
grant execute on function public.propose_mandatory_control(text, text, text, text[], smallint[], boolean, boolean) to authenticated;
grant execute on function public.decide_mandatory_control(uuid, boolean, text) to authenticated;
grant execute on function public.deactivate_mandatory_control(uuid, text) to authenticated;
grant execute on function public.declare_no_mandatory_controls(text) to authenticated;

-- ---------------------------------------------------------------------
-- create_questionnaire: as in 005, plus the applicable mandatory controls
-- (even when the tier or the frameworks would not pull them), FIRST in
-- the questionnaire (pre-qualification), with the effect frozen on the item.
-- ---------------------------------------------------------------------
create or replace function public.create_questionnaire(p_name text, p_frameworks uuid[], p_tier integer default null,
  p_solution text default null, p_vendor uuid default null, p_profile uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid;
  v_n    int;
  v_data text;
  v_int  text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode montar questionário';
  end if;
  if p_frameworks is null or cardinality(p_frameworks) = 0 then
    raise exception 'Escolha pelo menos um framework';
  end if;
  select t_data_type, integration_effective into v_data, v_int from public.vendors where id = p_vendor;

  insert into public.questionnaires (name, vendor_id, tier, solution_type, framework_ids, profile_id, is_demo, created_by)
  values (p_name, p_vendor, p_tier, p_solution, p_frameworks, p_profile,
          coalesce((select is_demo from public.vendors where id = p_vendor), false), auth.uid())
  returning id into v_id;

  with mand as (
    select m.control_id, m.effect from public.mandatory_controls m
     where m.status = 'aprovado' and public.mandatory_applies(m, p_tier, p_solution, v_data, v_int)
  ), regular as (
    select q.*, 1 as src
      from public.preview_questionnaire(p_frameworks, p_tier, p_solution)
           with ordinality as q(control_id, code, domain, title, question, evidence_hint, weight, depth, refs, requirement_ids, n)
  ), extra as (
    -- mandatory controls outside the chosen frameworks/tier: refs from all active frameworks
    select c.id, c.code, c.domain, c.title, c.question, c.evidence_hint, c.weight, c.depth,
           coalesce(array_agg(f.code || ' ' || r.ref order by f.code, r.ref) filter (where f.id is not null), '{}'),
           coalesce(array_agg(r.id order by f.code, r.ref) filter (where f.id is not null), '{}'),
           0::bigint, 0
      from public.controls c
      join mand on mand.control_id = c.id
      left join public.control_mappings cm on cm.control_id = c.id
      left join public.framework_requirements r on r.id = cm.requirement_id
      left join public.frameworks f on f.id = r.framework_id and f.active
     where c.active and not exists (select 1 from regular g where g.control_id = c.id)
     group by c.id
  ), allq as (
    select * from regular union all select * from extra
  )
  insert into public.questionnaire_items (questionnaire_id, position, control_id, code, domain, title, question,
                                          evidence_hint, weight, refs, requirement_ids, mandatory_effect)
  select v_id, (row_number() over (order by (mand.effect is null), case when mand.effect is not null then a.code end, a.n))::smallint,
         a.control_id, a.code, a.domain, a.title, a.question, a.evidence_hint, a.weight, a.refs, a.requirement_ids,
         mand.effect
    from allq a left join mand on mand.control_id = a.control_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Nenhum controle se aplica a essa combinação';
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Result per mandatory item. Calculated, never typed.
--   atende       Sim + "comprova" (Tier 1-2) or Sim (Tier 3)
--   pendente     no answer yet, or Sim without validated evidence (Tier 1-2)
--   aceito       not met, exige_aceite, with an accepted risk in the register
--   nao_atende   Parcial, Não or N/A
-- ---------------------------------------------------------------------
create or replace function public.mandatory_status(p_assessment uuid)
returns table (item_position smallint, code text, title text, effect text, answer text,
               review_verdict text, result text, risk_id uuid, risk_status text)
language sql
stable
security definer
set search_path = ''
as $$
  select it.position, it.code, it.title, it.mandatory_effect, ans.answer, rv.verdict,
         case
           when ans.answer = 'sim' and (coalesce(q.tier, 1) = 3 or rv.verdict = 'comprova') then 'atende'
           when ans.answer is null or ans.answer = 'sim' then 'pendente'
           when it.mandatory_effect = 'exige_aceite' and vr.status = 'aceito' then 'aceito'
           else 'nao_atende'
         end,
         vr.id, vr.status
    from public.assessments a
    join public.questionnaires q on q.id = a.questionnaire_id
    join public.questionnaire_items it on it.questionnaire_id = q.id and it.mandatory_effect is not null
    left join public.assessment_answers ans on ans.assessment_id = a.id and ans.position = it.position
    left join public.answer_reviews rv on rv.assessment_id = a.id and rv.position = it.position
    left join lateral (
      select r.id, r.status from public.vendor_risks r
       where r.vendor_id = a.vendor_id and r.source = 'tprm'
         and r.source_ref = 'controle_obrigatorio:' || it.code and r.status <> 'encerrado'
       order by r.created_at desc limit 1) vr on true
   where a.id = p_assessment
     and public.is_member()
   order by it.position;
$$;

revoke all on function public.mandatory_status(uuid) from public, anon;
grant execute on function public.mandatory_status(uuid) to authenticated;

-- Opens the risk that goes through the existing acceptance flow (alçada).
create or replace function public.open_mandatory_risk(p_assessment uuid, p_position smallint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s  record;
  v_a  public.assessments%rowtype;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin';
  end if;
  select * into v_a from public.assessments where id = p_assessment;
  select * into v_s from public.mandatory_status(p_assessment) s where s.item_position = p_position;
  if v_s is null or v_s.effect <> 'exige_aceite' or v_s.result <> 'nao_atende' then
    raise exception 'Só controle obrigatório "exige aceite" não atendido abre risco para aceite';
  end if;
  if v_s.risk_id is not null then
    return v_s.risk_id;
  end if;
  insert into public.vendor_risks (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
                                   existing_controls, response, source, source_ref, is_demo)
  values (v_a.vendor_id, left('Controle obrigatório não atendido: ' || v_s.code || ' · ' || v_s.title, 200),
          'seguranca', 3, 4, 3, 4, 'Descrever o controle compensatório antes de pedir o aceite.', 'tratar',
          'tprm', 'controle_obrigatorio:' || v_s.code, v_a.is_demo)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.open_mandatory_risk(uuid, smallint) from public, anon;
grant execute on function public.open_mandatory_risk(uuid, smallint) to authenticated;

-- ---------------------------------------------------------------------
-- decide_vendor: as in 018, plus the mandatory-control gate. Only "vetado"
-- passes with a mandatory control unmet. The status goes into the snapshot.
-- ---------------------------------------------------------------------
create or replace function public.decide_vendor(p_assessment uuid, p_verdict text, p_justification text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a        public.assessments%rowtype;
  v_snap     jsonb;
  v_computed text;
  v_rank_c   int;
  v_rank_p   int;
  v_plan     boolean;
  v_missing  int;
  v_just     text := btrim(coalesce(p_justification, ''));
  v_exc      boolean;
  v_id       uuid;
  v_mand     jsonb;
  v_block    text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode decidir';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if not found or v_a.status <> 'concluido' then
    raise exception 'Esta avaliação precisa estar concluída para a decisão';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  select rank, requires_plan into v_rank_p, v_plan from public.score_verdicts where id = p_verdict;
  if v_rank_p is null then
    raise exception 'Veredito inválido';
  end if;
  perform public.expire_vendor_decisions(p_assessment);
  if exists (select 1 from public.vendor_decisions where assessment_id = p_assessment and status in ('pendente', 'vigente')) then
    raise exception 'Esta avaliação já tem decisão vigente ou pendente';
  end if;

  select coalesce(jsonb_agg(to_jsonb(s)), '[]') into v_mand from public.mandatory_status(p_assessment) s;
  if p_verdict <> 'vetado' then
    select string_agg(s.code || ' (' || s.result || ')', ', ') into v_block
      from public.mandatory_status(p_assessment) s
     where s.result not in ('atende', 'aceito');
    if v_block is not null then
      raise exception 'Controle obrigatório não atendido: %. Eliminatório só com correção; "exige aceite" precisa de aceite de risco vigente', v_block;
    end if;
  end if;

  v_snap := public.vendor_scorecard(p_assessment) || jsonb_build_object('mandatory_controls', v_mand);
  v_computed := v_snap ->> 'computed_verdict';
  select rank into v_rank_c from public.score_verdicts where id = v_computed;
  v_exc := v_rank_p < v_rank_c;

  if v_plan then
    select count(*) into v_missing from public.findings f
     where f.assessment_id = p_assessment and f.status not in ('encerrado', 'descartado')
       and not exists (select 1 from public.remediation_actions r where r.finding_id = f.id);
    if v_missing > 0 then
      raise exception 'Plano de remediação obrigatório: % achado(s) aberto(s) sem ação', v_missing;
    end if;
  end if;

  insert into public.vendor_decisions (vendor_id, assessment_id, snapshot, final_score, grade, computed_verdict,
                                       verdict, is_exception, justification, status, decided_by)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid())
  returning id into v_id;

  if not v_exc then
    perform public.decision_activate(v_id);
  end if;
  return v_id;
end;
$$;

revoke all on function public.decide_vendor(uuid, text, text) from public, anon;
grant execute on function public.decide_vendor(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Gaps: vendors with a current decision whose questionnaire did not have
-- a mandatory control that applies to them today. Due: next review, or 90
-- days for critical vendors. Never an automatic rejection.
-- ---------------------------------------------------------------------
create or replace function public.mandatory_gaps()
returns table (vendor_id uuid, vendor_name text, is_critical boolean, control_code text, control_title text,
               effect text, approved_at timestamptz, due_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.name, v.is_critical, c.code, c.title, m.effect, m.decided_at,
         case when v.is_critical then least(coalesce(v.next_review_at, (m.decided_at + interval '90 days')::date),
                                            (m.decided_at + interval '90 days')::date)
              else v.next_review_at end
    from public.vendor_decisions d
    join public.vendors v on v.id = d.vendor_id
    join public.assessments a on a.id = d.assessment_id
    cross join public.mandatory_controls m
    join public.controls c on c.id = m.control_id
   where public.is_member()
     and d.status = 'vigente'
     and m.status = 'aprovado'
     and public.mandatory_applies(m, v.tier, v.solution_type, v.t_data_type, v.integration_effective)
     and not exists (select 1 from public.questionnaire_items it
                      where it.questionnaire_id = a.questionnaire_id and it.control_id = m.control_id
                        and it.mandatory_effect is not null)
   order by v.is_critical desc, v.name, c.code;
$$;

revoke all on function public.mandatory_gaps() from public, anon;
grant execute on function public.mandatory_gaps() to authenticated;

-- ---------------------------------------------------------------------
-- Vendor portal: as in 023, plus which items are company mandatory controls
-- (with the reason the company gives; the effect stays internal) and the
-- vendor's answer to the system-integration question (030).
-- ---------------------------------------------------------------------
create or replace function public.vendor_assessment_open(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.assessments%rowtype;
begin
  if v_c.id is null then
    return null;
  end if;
  select * into v_a from public.assessments a
   where a.id = p_assessment and a.vendor_id = v_c.vendor_id
     and a.status in ('enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido');
  if v_a.id is null then
    return null;
  end if;
  if v_a.first_opened_at is null and v_a.status in ('enviado', 'em_andamento') then
    update public.assessments set first_opened_at = now() where id = v_a.id;
  end if;
  return jsonb_build_object(
    'id', v_a.id,
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'questionnaire', (select name from public.questionnaires where id = v_a.questionnaire_id),
    'contact_name', v_c.name,
    'due_date', v_a.due_date,
    'status', v_a.status,
    'editable', v_a.status in ('enviado', 'em_andamento') and v_a.due_date >= current_date,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint, 'mandatory', i.mandatory_effect is not null,
                 'rationale', (select m.rationale from public.mandatory_controls m
                                where m.control_id = i.control_id and m.status = 'aprovado'
                                  and i.mandatory_effect is not null)) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id),
    'integration', public.vendor_integration(),
    'files', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'position', f.position, 'file_name', f.file_name, 'size_bytes', f.size_bytes,
                 'sha256', f.sha256, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
              from public.answer_evidence_files f where f.assessment_id = v_a.id)
  );
end;
$$;

