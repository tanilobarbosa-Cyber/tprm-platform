-- =====================================================================
-- TPRM Platform - Migração 066: ficha da decisão, lida só da foto
--
--   Etapa 2 (D1, decisão explicável), fatia 2.3 do ROADMAP.
--
--   Problema: a foto da decisão (065) tem o modelo e as respostas, mas a
--   tela mostra só a nota e o veredito. Falta o que o mercado e o auditor
--   pedem no registro da decisão: quem decidiu e com qual papel, quem
--   aprovou, as condições ligadas aos achados, a validade, a versão do
--   modelo, e um aviso claro quando o modelo mudou depois. E o nome de
--   quem decidiu só existia "ao vivo" (perfil de hoje): se a pessoa troca
--   de nome ou de papel, o registro antigo muda junto.
--
--   Correção:
--     1. vendor_decisions ganha decided_by_name, decided_by_role e
--        approved_by_name, gravados pelo banco: o nome e o papel de quem
--        decidiu na hora de gravar (gatilho de 065, ampliado) e o nome de
--        quem aprovou na hora da aprovação (gatilho de 059, ampliado).
--        Ficam imutáveis depois de gravados. Decisões antigas ficam sem
--        eles: a ficha mostra o nome de hoje, marcado como "nome atual".
--     2. A foto de decisão nova ganha "findings_open": os achados abertos
--        na data (código, título, severidade, bloqueio, prazo, ações), que
--        são as condições de uma aprovação condicional.
--     3. public.decision_sheet(decisão): devolve a ficha em JSON, no escopo
--        de quem pergunta (can_see_vendor): a decisão como foi gravada, a
--        foto, os nomes, o modelo vigente hoje x o da decisão (aviso de
--        modelo alterado) e o cálculo de hoje, separado, como "prévia".
--
--   Teste: supabase/tests/regressao/r43_d1_23_ficha_decisao.sql.
--   Prova: supabase/tests/066_prova_staging.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 065.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Nome e papel congelados ----------------------------------------------
alter table public.vendor_decisions
  add column if not exists decided_by_name  text,
  add column if not exists decided_by_role  text,
  add column if not exists approved_by_name text;
comment on column public.vendor_decisions.decided_by_name is 'D1 2.3: nome de quem decidiu, na hora da decisão (gravado pelo banco). Nulo = decisão anterior à 066.';
comment on column public.vendor_decisions.decided_by_role is 'D1 2.3: papel de quem decidiu, na hora da decisão (gravado pelo banco).';
comment on column public.vendor_decisions.approved_by_name is 'D1 2.3: nome de quem aprovou a exceção, na hora da aprovação (gravado pelo banco).';

-- Gatilho da 065 ampliado: além de versão, hash, modelo e respostas, grava
-- quem decidiu e os achados abertos na data. Ninguém escolhe esses campos.
create or replace function public.vendor_decisions_stamp_model()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg  jsonb := private.scorecard_model_config();
  v_sha  text  := public.scorecard_model_sha256(v_cfg);
  v_m    public.scorecard_models%rowtype;
  v_ans  jsonb;
  v_fnd  jsonb;
begin
  select * into v_m from public.scorecard_models where status = 'vigente';
  -- Todas as respostas, não só as lacunas: a foto basta sozinha para refazer a conta.
  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'domain', i.domain,
           'weight', i.weight, 'answer', a.answer, 'review', r.verdict) order by i.position), '[]')
    into v_ans
    from public.assessments s
    join public.questionnaire_items i on i.questionnaire_id = s.questionnaire_id
    left join public.assessment_answers a on a.assessment_id = s.id and a.position = i.position
    left join public.answer_reviews r on r.assessment_id = s.id and r.position = i.position
   where s.id = new.assessment_id;
  -- 066: achados abertos na data = condições da aprovação condicional.
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.control_code, 'title', f.title,
           'severity', f.severity, 'is_blocker', f.is_blocker, 'status', f.status, 'due_date', f.due_date,
           'actions', (select count(*) from public.remediation_actions ra where ra.finding_id = f.id))
           order by case f.severity when 'critico' then 1 when 'alto' then 2 when 'medio' then 3 else 4 end, f.control_code), '[]')
    into v_fnd
    from public.findings f
   where f.assessment_id = new.assessment_id and f.status not in ('encerrado', 'descartado');
  new.model_version := v_m.version;
  new.config_sha256 := v_sha;
  new.model_hash_ok := (v_m.version is not null and v_m.config_sha256 = v_sha);
  select p.display_name, p.role into new.decided_by_name, new.decided_by_role
    from public.profiles p where p.user_id = new.decided_by;
  new.approved_by_name := null;
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb) || jsonb_build_object(
    'model', jsonb_build_object('version', v_m.version, 'sha256', v_sha,
                                'registered_sha256', v_m.config_sha256,
                                'hash_ok', new.model_hash_ok, 'config', v_cfg),
    'answers', v_ans,
    'findings_open', v_fnd,
    'decided_by', jsonb_build_object('name', new.decided_by_name, 'role', new.decided_by_role));
  return new;
end;
$$;
revoke all on function public.vendor_decisions_stamp_model() from public, anon, authenticated;

-- Gatilho da 059 ampliado: papel e, agora, nome de quem aprovou, na hora.
create or replace function public.vendor_decisions_approver_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approved_by is null then
    new.approved_role := null;
    new.approved_by_name := null;
  elsif new.approved_by is distinct from old.approved_by then
    new.approved_role := public.app_role();
    new.approved_by_name := (select p.display_name from public.profiles p where p.user_id = new.approved_by);
  else
    new.approved_role := old.approved_role;
    new.approved_by_name := old.approved_by_name;
  end if;
  return new;
end;
$$;
revoke all on function public.vendor_decisions_approver_role() from public, anon, authenticated;
drop trigger if exists vendor_decisions_approver_role on public.vendor_decisions;
create trigger vendor_decisions_approver_role before update of approved_by, approved_role, approved_by_name on public.vendor_decisions
  for each row execute function public.vendor_decisions_approver_role();

-- Imutabilidade da 065 ampliada aos nomes congelados.
create or replace function public.vendor_decisions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.vendor_id is distinct from old.vendor_id
     or new.assessment_id is distinct from old.assessment_id or new.snapshot is distinct from old.snapshot
     or new.final_score is distinct from old.final_score or new.grade is distinct from old.grade
     or new.computed_verdict is distinct from old.computed_verdict or new.verdict is distinct from old.verdict
     or new.is_exception is distinct from old.is_exception or new.justification is distinct from old.justification
     or new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
     or new.rule_version is distinct from old.rule_version or new.model_version is distinct from old.model_version
     or new.config_sha256 is distinct from old.config_sha256 or new.model_hash_ok is distinct from old.model_hash_ok
     or new.decided_by_name is distinct from old.decided_by_name or new.decided_by_role is distinct from old.decided_by_role then
    raise exception 'Decisão registrada não muda: a foto, o veredito, a justificativa, o autor e a versão do modelo ficam como foram gravados. Registre uma decisão nova';
  end if;
  return new;
end;
$$;
revoke all on function public.vendor_decisions_immutable() from public, anon, authenticated;

-- 3. Ficha da decisão ---------------------------------------------------------
create or replace function public.decision_sheet(p_decision uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_d     public.vendor_decisions%rowtype;
  v_m     public.scorecard_models%rowtype;
  v_sha   text;
  v_prev  jsonb;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver a ficha da decisão';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision;
  -- Fora do escopo responde como "não encontrado" (como a 050).
  if not found or not public.can_see_vendor(v_d.vendor_id) then
    return null;
  end if;
  select * into v_m from public.scorecard_models where status = 'vigente';
  v_sha := public.scorecard_model_sha256(private.scorecard_model_config());
  -- Cálculo de hoje, só como prévia: nunca substitui a foto.
  select jsonb_build_object('final_score', c -> 'final_score', 'grade', c ->> 'grade',
           'computed_verdict', c ->> 'computed_verdict', 'rule_version', c -> 'config' ->> 'rule_version')
    into v_prev
    from (select public.vendor_scorecard(v_d.assessment_id) c) x;
  return jsonb_build_object(
    'decision', jsonb_build_object(
      'id', v_d.id, 'vendor_id', v_d.vendor_id, 'assessment_id', v_d.assessment_id,
      'vendor_name', (select v.name from public.vendors v where v.id = v_d.vendor_id),
      'verdict', v_d.verdict, 'computed_verdict', v_d.computed_verdict, 'is_exception', v_d.is_exception,
      'justification', v_d.justification, 'status', v_d.status,
      'final_score', v_d.final_score, 'grade', v_d.grade,
      'decided_at', v_d.decided_at, 'valid_until', v_d.valid_until,
      'approved_at', v_d.approved_at, 'approval_note', v_d.approval_note, 'approved_role', v_d.approved_role,
      'exception_valid_until', v_d.exception_valid_until,
      'rule_version', v_d.rule_version, 'model_version', v_d.model_version,
      'config_sha256', v_d.config_sha256, 'model_hash_ok', v_d.model_hash_ok),
    -- Nome congelado na hora; sem ele (decisão anterior à 066), o nome de hoje, marcado.
    'decided_by', jsonb_build_object(
      'name', coalesce(v_d.decided_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.decided_by)),
      'role', coalesce(v_d.decided_by_role, (select p.role from public.profiles p where p.user_id = v_d.decided_by)),
      'frozen', v_d.decided_by_name is not null),
    'approved_by', case when v_d.approved_by is null then null else jsonb_build_object(
      'name', coalesce(v_d.approved_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.approved_by)),
      'role', v_d.approved_role,
      'frozen', v_d.approved_by_name is not null) end,
    'model_now', jsonb_build_object('version', v_m.version, 'registered_sha256', v_m.config_sha256,
                                    'current_sha256', v_sha, 'matches', v_m.config_sha256 = v_sha),
    -- Modelo alterado: outra versão vigente, ou o modelo de hoje não é o usado na decisão.
    'model_changed', v_d.model_version is not null
                     and (v_d.model_version is distinct from v_m.version or v_d.config_sha256 is distinct from v_sha),
    'snapshot', v_d.snapshot,
    'preview', v_prev);
end;
$$;
comment on function public.decision_sheet(uuid) is 'D1 2.3: ficha da decisão, lida da foto, com nomes congelados, aviso de modelo alterado e o cálculo de hoje só como prévia. No escopo de quem pergunta.';
revoke all on function public.decision_sheet(uuid) from public, anon;
grant execute on function public.decision_sheet(uuid) to authenticated;

commit;
