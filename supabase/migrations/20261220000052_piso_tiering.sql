-- =====================================================================
-- TPRM Platform - Migração 052: piso de tiering e avaliação desatualizada
--
--   Etapa 1b, fatia C1.1 do ROADMAP (achado U15 = revisão independente M5).
--   Regra da nota passa a I3-v2.1 (cada fatia da Fase 1 sobe a versão).
--
--   Problema: o tier era só a soma dos pontos (SPEC 5.1). Dado sensível em
--   volume alto com criticidade baixa somava 6 (Tier 2, revalidação em 24
--   meses); dado sensível com acesso lógico somava 8 (Tier 2). No mercado,
--   dado sensível em escala (LGPD art. 5º II e art. 11) ou acesso lógico
--   ou privilegiado a sistemas internos põe o fornecedor no nível mais alto
--   (NIST CSF 2.0 GV.SC-04; ISO 27001 A.5.19 e A.5.20).
--
--   Correção:
--     1. Piso em vendors_compute(): Tier 1 quando
--          * dado sensível (ou de crianças) em volume médio ou alto, ou
--          * nível de acesso efetivo "lógico" (analista, integração
--            essencial ou cenário de integração com conector, VPN, agente,
--            add-on ou banco de dados).
--        A soma de pontos continua gravada em tier_score; o piso só sobe.
--        Integração "não sei" segue valendo "dados" (tier provisório).
--     2. assessment_outdated(avaliação): a avaliação foi feita com
--        questionário de tier menos exigente que o tier atual do fornecedor
--        (ex.: questionário Tier 2, fornecedor agora Tier 1). Questionário
--        sem tier responde tudo e nunca fica desatualizado.
--     3. vendor_scorecard() mostra o tier da avaliação, o do fornecedor, se
--        está desatualizada e a versão da regra (scorecard_rule_version()).
--     4. decide_vendor(): com avaliação desatualizada, só aceita "vetado";
--        para aprovar, reavaliar com o questionário do tier atual.
--     5. Fornecedores existentes: o UPDATE no fim recalcula o tier de todos
--        (o gatilho faz a conta); quem subiu de tier ganha nova data de
--        reavaliação pela regra de sempre (Tier 1 = 12 meses).
--
--   Teste: supabase/tests/regressao/r20_c11_piso_tiering.sql (T01, T01b e positivos).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 051.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 0. Versão da regra da nota, num lugar só (as próximas fatias trocam aqui).
create or replace function public.scorecard_rule_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'I3-v2.1'::text $$;
grant execute on function public.scorecard_rule_version() to authenticated;

-- 1. Piso de tiering (corpo igual ao da 030, mais o piso) ---------------------------------------
create or replace function public.vendors_compute()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_score  smallint;
  v_tier   smallint;
  v_others int;
  v_access text;
  v_rank   int;
begin
  -- Client-sent values for computed fields are ignored.
  if tg_op = 'UPDATE' then
    new.integration_answer_vendor := old.integration_answer_vendor;
    new.integration_vendor_at := old.integration_vendor_at;
  elsif current_setting('tprm.vendor_integration', true) is distinct from 'on' then
    new.integration_answer_vendor := null;
    new.integration_vendor_at := null;
  end if;
  if current_setting('tprm.vendor_integration', true) = 'on' and tg_op = 'UPDATE' then
    -- Only vendor_set_integration() reaches here; it sets the GUC locally.
    new.integration_answer_vendor := nullif(current_setting('tprm.vendor_integration_answer', true), '');
    new.integration_vendor_at := now();
    -- A new vendor answer reopens any written override by the analyst.
    if new.integration_answer_vendor is distinct from old.integration_answer_vendor then
      new.integration_override_reason := null;
    end if;
  end if;

  -- Analyst answer: who and when.
  if (tg_op = 'INSERT' and new.integration_answer_analyst is not null)
     or (tg_op = 'UPDATE' and new.integration_answer_analyst is distinct from old.integration_answer_analyst) then
    new.integration_analyst_by := auth.uid();
    new.integration_analyst_at := now();
  elsif tg_op = 'UPDATE' then
    new.integration_analyst_by := old.integration_analyst_by;
    new.integration_analyst_at := old.integration_analyst_at;
  end if;

  -- Most conservative answer wins.
  if 'sim' in (new.integration_answer_analyst, new.integration_answer_vendor) then
    new.integration_effective := 'sim';
  elsif 'nao' in (new.integration_answer_analyst, new.integration_answer_vendor) then
    new.integration_effective := 'nao';
  else
    new.integration_effective := 'nao_sei';
  end if;
  new.integration_divergent := new.integration_answer_analyst is not null
                               and new.integration_answer_vendor is not null
                               and new.integration_answer_analyst <> 'nao_sei'
                               and new.integration_answer_vendor <> 'nao_sei'
                               and new.integration_answer_analyst <> new.integration_answer_vendor;

  -- Analyst may keep "nao" against the vendor's "sim", only in writing.
  if new.integration_divergent and new.integration_answer_analyst = 'nao'
     and coalesce(char_length(btrim(new.integration_override_reason)), 0) >= 10 then
    if tg_op = 'UPDATE' and new.integration_override_reason is distinct from old.integration_override_reason
       and not public.is_staff() then
      raise exception 'Só analista ou admin registra por que vale o "não"';
    end if;
    new.integration_effective := 'nao';
  end if;

  if new.integration_effective <> 'sim' then
    new.integration_scenarios := '{}';
    new.integration_essential := false;
  end if;

  -- Effective access level: never below what the analyst marked.
  v_access := new.t_access_level;
  if new.integration_effective = 'sim' then
    v_access := public.integration_access_level(new.integration_scenarios);
  elsif new.integration_effective = 'nao_sei' then
    v_access := 'dados';
  end if;
  if new.t_access_level is not null then
    v_rank := greatest(array_position(array['nenhum', 'dados', 'logico'], new.t_access_level),
                       array_position(array['nenhum', 'dados', 'logico'], v_access));
    v_access := (array['nenhum', 'dados', 'logico'])[v_rank];
  end if;
  new.effective_access_level := v_access;
  new.tier_provisional := new.integration_effective = 'nao_sei';

  -- Tier: computed from the answers (SPEC 5.1).
  if new.t_data_type is null or v_access is null
     or new.t_business_crit is null or new.t_volume is null then
    v_score := null;
    v_tier := null;
  else
    v_score :=
      (case new.t_data_type when 'nenhum' then 0 when 'pessoal' then 2 else 4 end) +
      (case v_access when 'nenhum' then 0 when 'dados' then 2 else 4 end) +
      (case new.t_business_crit when 'baixa' then 0 when 'media' then 2 else 4 end) +
      (case new.t_volume when 'baixo' then 0 when 'medio' then 1 else 2 end);
    v_tier := case when v_score >= 10 then 1 when v_score >= 5 then 2 else 3 end;
    -- Essential integration with logical access: at least Tier 2.
    if new.integration_essential and v_access = 'logico' then
      v_tier := least(v_tier, 2);
    end if;
    -- 052 (C1.1): piso de Tier 1 para dado sensível em escala ou acesso lógico.
    if (new.t_data_type = 'sensivel' and new.t_volume in ('medio', 'alto')) or v_access = 'logico' then
      v_tier := 1;
    end if;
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

-- 2. Avaliação desatualizada ---------------------------------------------------------------------
-- Interna: quem chama (vendor_scorecard, decide_vendor) já conferiu papel e escopo.
create or replace function public.assessment_outdated(p_assessment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(q.tier is not null and v.tier is not null and v.tier < q.tier, false)
    from public.assessments a
    join public.questionnaires q on q.id = a.questionnaire_id
    join public.vendors v on v.id = a.vendor_id
   where a.id = p_assessment;
$$;
revoke all on function public.assessment_outdated(uuid) from public, anon, authenticated;

-- 3. Scorecard com o tier da avaliação e a versão da regra (corpo da 050, mais o bloco "tiering") ----
create or replace function public.vendor_scorecard(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res  jsonb;
  v_prev uuid;
  v_vendor uuid;
  v_ref  timestamptz;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver o scorecard';
  end if;
  select vendor_id, coalesce(closed_at, created_at) into v_vendor, v_ref from public.assessments where id = p_assessment;
  -- 050: fora do escopo responde como "não encontrado".
  if v_vendor is null or not public.can_see_vendor(v_vendor) then
    return null;
  end if;
  v_res := public.scorecard_compute(p_assessment);
  -- 052: versão da regra num lugar só; tier da avaliação x tier atual do fornecedor.
  v_res := jsonb_set(v_res, '{config,rule_version}', to_jsonb(public.scorecard_rule_version()));
  v_res := v_res || jsonb_build_object('tiering', (
    select jsonb_build_object('assessment_tier', q.tier, 'vendor_tier', v.tier,
                              'outdated', public.assessment_outdated(p_assessment), 'rule', 'TIER-v2')
      from public.assessments a
      join public.questionnaires q on q.id = a.questionnaire_id
      join public.vendors v on v.id = a.vendor_id
     where a.id = p_assessment));
  select id into v_prev from public.assessments
   where vendor_id = v_vendor and status = 'concluido' and id <> p_assessment and closed_at < v_ref
   order by closed_at desc limit 1;
  if v_prev is not null then
    v_res := v_res || jsonb_build_object('previous', (
      select jsonb_build_object('assessment_id', v_prev, 'closed_at', c ->> 'closed_at', 'final_score', c -> 'final_score', 'grade', c -> 'grade')
      from (select public.scorecard_compute(v_prev) c) x));
  end if;
  return v_res;
end;
$$;
revoke all on function public.vendor_scorecard(uuid) from public, anon;
grant execute on function public.vendor_scorecard(uuid) to authenticated;

-- 4. Decisão: avaliação desatualizada só aceita "vetado" (corpo da 051, mais a trava) ---------------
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
  if not coalesce(public.app_role() = 'analyst', false) then  -- 051: admin fora
    raise exception 'Somente o analista decide o fornecedor (o admin administra o sistema, não aplica a régua de risco)';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if not found or v_a.status <> 'concluido' then
    raise exception 'Esta avaliação precisa estar concluída para a decisão';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  -- 052 (C1.1): o fornecedor subiu de tier depois do questionário; a avaliação não cobre o tier atual.
  if p_verdict <> 'vetado' and public.assessment_outdated(p_assessment) then
    raise exception 'Avaliação desatualizada: o questionário foi do Tier %, e o fornecedor agora é Tier %. Reavalie com o questionário do tier atual (ou registre vetado)',
      (select q.tier from public.questionnaires q where q.id = v_a.questionnaire_id),
      (select v.tier from public.vendors v where v.id = v_a.vendor_id);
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
    select string_agg(s.title || ' (' || s.code || ') ' ||
             case when s.effect = 'eliminatorio'
                  then 'não atendido. Por ser eliminatório, só aprova depois da correção pelo fornecedor (ou com veredito vetado)'
                  when s.result = 'pendente'
                  then 'ainda sem resposta conclusiva. Conclua a revisão ou registre o aceite formal de risco'
                  else 'não atendido. Precisa de aceite formal de risco aprovado pela alçada' end,
             '; ' order by s.item_position) into v_block
      from public.mandatory_status(p_assessment) s
     where s.result not in ('atende', 'aceito');
    if v_block is not null then
      raise exception 'Controle obrigatório não atendido: %.', v_block;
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

-- 5. Recalcula o tier de quem já está cadastrado (o gatilho faz a conta e grava na trilha).
update public.vendors set t_data_type = t_data_type
 where (t_data_type = 'sensivel' and t_volume in ('medio', 'alto'))
    or effective_access_level = 'logico';

commit;
