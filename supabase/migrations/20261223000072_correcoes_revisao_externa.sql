-- Migração 072 (etapa 5.0a): correções da revisão externa do código (Gemini, 22/12/2026) e da retestagem
-- independente. Nenhuma regra de negócio muda; fecha brechas.
--
-- G-03  N/A de pergunta de entrada pede parecer em qualquer tier (antes o Tier 3 concluía sem parecer).
-- G-04  Queda de residual/inerente e de severidade de achado medida contra a linha de base (pico desde a
--       última aprovação de CISO/comitê), para não rebaixar em degraus; troca de categoria com residual acima
--       do apetite ou com aceite aberto também vai para CISO/comitê.
-- G-01  TRUNCATE, REFERENCES e TRIGGER saem dos papéis da API em todas as tabelas; RLS forçado e trava de
--       TRUNCATE nas tabelas que faltavam.
-- G-07  appetite_for e is_eligible_owner fora da API; última revisão do modelo só para membros.
-- G-08  Mudança de tier nunca adia a reavaliação; contato não muda o cadastro com questionário vencido.
-- G-09  % de evidência sem arredondar para cima; obrigatório e achado usam a mesma regra do N/A de entrada.
-- G-10  decide_vendor exige MFA na entrada; remediation_actions_guard usa private.trusted_backend().
-- G-11  Data de Brasília (não UTC) em toda regra de prazo e validade.
-- G-12  Trilha grava o id de scorecard_models (version) e indicator_targets (code).
-- Retestagem: peso e "ativo" de controle que entra na nota travam também pelo SQL Editor (como a 068).
--
-- As funções abaixo são a definição vigente com a mudança aplicada (gerada a partir do banco do CI e revisada).
begin;

-- ================================================================================================
-- G-03: todo N/A de pergunta de entrada (e de bloqueio ou obrigatório) pede parecer, em qualquer tier
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.assessment_pending_reviews(p_assessment uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)::int
    from public.assessments a
    join public.vendors v on v.id = a.vendor_id
    join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id
    join public.assessment_answers ans on ans.assessment_id = a.id and ans.position = it.position
    left join public.answer_reviews rv on rv.assessment_id = a.id and rv.position = it.position
   where a.id = p_assessment
     and rv.verdict is null
     and (
       (ans.answer in ('sim', 'parcial') and not public.item_accepts_na(a.id, it.position))
       or (coalesce(v.tier, 1) in (1, 2) and ans.answer in ('sim', 'parcial', 'na'))
       -- 072 (G-03): no Tier 3 o N/A da pergunta de entrada também precisa do parecer na_aceito/na_recusado
       or (ans.answer = 'na' and (it.gate_question is not null or not public.item_accepts_na(a.id, it.position)))
     );
$function$;

-- ================================================================================================
-- G-09: obrigatório com N/A de entrada aceito não conta como 'não atende'; achado segue a mesma regra do veto
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.mandatory_status(p_assessment uuid)
 RETURNS TABLE(item_position smallint, code text, title text, effect text, answer text, review_verdict text, result text, risk_id uuid, risk_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select it.position, it.code, it.title, it.mandatory_effect, ans.answer, rv.verdict,
         case  -- 053: regra única (control_fails); Tier 3 por declaração usa o tier do FORNECEDOR
           when ans.answer is null then 'pendente'
           when (public.control_fails(ans.answer, rv.verdict) or (ans.answer = 'na' and not coalesce(public.gate_na_accepted(a.id, it.position, rv.verdict), false)))
                and it.mandatory_effect = 'exige_aceite' and vr.status = 'aceito' then 'aceito'
           when public.control_fails(ans.answer, rv.verdict)
                or (ans.answer = 'na' and not coalesce(public.gate_na_accepted(a.id, it.position, rv.verdict), false)) then 'nao_atende'
           when ans.answer = 'sim' and (rv.verdict = 'comprova' or (coalesce(v.tier, 1) = 3 and rv.verdict = 'so_declara')) then 'atende'
           else 'pendente'
         end,
         vr.id, vr.status
    from public.assessments a
    join public.questionnaires q on q.id = a.questionnaire_id
    join public.vendors v on v.id = a.vendor_id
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
     and public.can_see_vendor(a.vendor_id)  -- 050
   order by it.position;
$function$;
CREATE OR REPLACE FUNCTION public.generate_findings(p_assessment uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     answer, review, is_blocker, severity, origin, rule_version)
  select v_vendor, x.assessment_id, x.position, x.control_id, x.code,
         left(x.code || ' · ' || x.title, 200),
         left(
           case
             when x.review = 'na_recusado' or x.answer = 'na' then 'Resposta "N/A" recusada pelo analista para: '
             when x.review = 'contradiz' then 'Evidência contradiz a resposta "' || x.answer_label || '" para: '
             when x.review = 'insuficiente' then 'Evidência insuficiente para a resposta "' || x.answer_label || '" em: '
             else 'Resposta "' || x.answer_label || '" para: '
           end || x.question
           || coalesce(E'\nComentário do fornecedor: ' || nullif(btrim(x.comment), ''), '')
           || coalesce(E'\nParecer do analista: ' || nullif(btrim(x.review_note), ''), '')
           || case when x.blocker then E'\nControle de bloqueio: veta a aprovação enquanto não for corrigido.' else '' end
           || E'\nReferências: ' || array_to_string(x.refs, ', '),
           2000),
         x.answer, x.review, x.blocker,
         case when x.blocker then 'critico' else
           (array['baixo', 'medio', 'alto', 'critico'])[
             greatest(1, least(4,
               case when x.weight >= 4 then 3 when x.weight = 3 then 2 else 1 end
               + case v_tier when 1 then 1 when 3 then -1 else 0 end
               -- Parcial e Sim com evidência insuficiente pesam um nível a menos; Não, contradiz e N/A recusado, não.
               - case when x.review in ('contradiz', 'na_recusado') then 0
                      when x.answer = 'parcial' or x.review = 'insuficiente' then 1 else 0 end))]
         end,
         'regra', 'v2'
  from (
    select ans.assessment_id, ans.position, ans.answer, ans.comment, r.verdict review, r.note review_note,
           it.control_id, it.code, it.title, it.question, it.refs, it.weight,
           case ans.answer when 'nao' then 'Não' when 'parcial' then 'Parcial' when 'sim' then 'Sim' else 'N/A' end answer_label,
           exists (select 1 from public.score_blockers b join public.vendors v on v.id = a.vendor_id
                    where b.id = it.code and b.active
                      and (b.tier_max is null or coalesce(v.tier, 1) <= b.tier_max)
                      and (not b.only_sensitive or v.t_data_type = 'sensivel')) blocker
      from public.assessment_answers ans
      join public.assessments a on a.id = ans.assessment_id
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = ans.position
      left join public.answer_reviews r on r.assessment_id = ans.assessment_id and r.position = ans.position
     where ans.assessment_id = p_assessment
  ) x
  where public.control_fails(x.answer, x.review) or (x.answer = 'na' and x.blocker and not coalesce(public.gate_na_accepted(x.assessment_id, x.position, x.review), false))
  on conflict (assessment_id, item_position) where assessment_id is not null and item_position is not null
  do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- ================================================================================================
-- G-09: % de evidência sem arredondar para cima (59,5% não vira 60%)
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.scorecard_compute(p_assessment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_a        public.assessments%rowtype;
  v_v        public.vendors%rowtype;
  v_q        public.questionnaires%rowtype;
  v_final    int;
  v_sec      int;
  v_priv     int;
  v_grade    text;
  v_verdict  text;
  v_blockers jsonb;
  v_min_pct  int;
  v_ev       jsonb;
  v_pct      int;
  v_res      jsonb;
  v_ext      public.external_scans%rowtype;
  v_div      jsonb := '[]';
  v_items    jsonb;
  v_domains  jsonb;
  v_exact    numeric;  -- 056: nota sem arredondar; é ela que se compara com as faixas
  v_sim_disc int;
  v_cov_min  int;
  v_cov      jsonb;
  v_cov_pct  numeric;
  v_floors   jsonb;
  v_incon    jsonb := '[]';
begin
  select * into v_a from public.assessments where id = p_assessment;
  if not found then
    return null;
  end if;
  select * into v_v from public.vendors where id = v_a.vendor_id;
  select * into v_q from public.questionnaires where id = v_a.questionnaire_id;
  select coalesce(evidence_min_pct, 60), coalesce(sim_sem_evidencia_score, 50), coalesce(coverage_min_pct, 70)
    into v_min_pct, v_sim_disc, v_cov_min from public.org_settings where id;
  v_min_pct := coalesce(v_min_pct, 60); v_sim_disc := coalesce(v_sim_disc, 50); v_cov_min := coalesce(v_cov_min, 70);

  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'title', i.title, 'domain', i.domain,
           'weight', i.weight, 'requirement_ids', to_jsonb(i.requirement_ids), 'answer', a.answer, 'review', r.verdict,
           'score', case when a.answer = 'na' and r.verdict = 'na_recusado' then 0  -- 053: N/A recusado vale Não
                         when a.answer is null or a.answer = 'na' then null
                         when r.verdict = 'contradiz' then 0
                         -- 056 (C1.4, antiga 2.6): Sim sem evidência que comprove vale o desconto, não 100.
                         when a.answer = 'sim' and r.verdict in ('so_declara', 'insuficiente') then v_sim_disc
                         when a.answer = 'sim' then 100
                         when a.answer = 'parcial' then 50
                         else 0 end,
           -- 062: N/A da pergunta de entrada ("Não") aceito pelo analista = "não se aplica" confirmado.
           'gate_na', (a.answer = 'na' and public.gate_na_accepted(p_assessment, i.position, r.verdict)))), '[]')
    into v_items
  from public.questionnaire_items i
  left join public.assessment_answers a on a.assessment_id = p_assessment and a.position = i.position
  left join public.answer_reviews r on r.assessment_id = p_assessment and r.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id;

  select coalesce(jsonb_agg(jsonb_build_object('domain', x.domain, 'dimension', x.dimension, 'weight', x.weight,
           'score', x.score, 'scored', x.scored, 'total', x.total, 'critical', x.critical, 'gate_na', x.gate_na)), '[]')
    into v_domains
  from (select it.domain, coalesce(d.dimension, 'seguranca') dimension, coalesce(d.weight, 0) weight, coalesce(d.critical, false) critical,
               sum(it.score * it.weight)::numeric / nullif(sum(it.weight) filter (where it.score is not null), 0) score,
               count(it.score)::int scored, count(*)::int total,
               count(*) filter (where it.gate_na)::int gate_na
        from jsonb_to_recordset(v_items) it(domain text, weight int, score int, gate_na boolean)
        left join public.score_domains d on d.id = it.domain
        group by it.domain, d.dimension, d.weight, d.critical) x;

  -- 056: sem arredondar. A nota exata decide faixa e conceito; a nota inteira exibida é truncada
  -- (85,9 aparece 85), para o número na tela nunca parecer acima da faixa que ele não atingiu.
  select sum(score * weight) / nullif(sum(weight), 0) into v_exact from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0;
  v_final := floor(v_exact)::int;
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_sec from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'seguranca';
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_priv from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'privacidade';

  select id into v_grade from public.score_grades where min_score <= coalesce(v_exact, 0) order by min_score desc limit 1;

  -- 056: cobertura pontuável = peso das perguntas com nota / peso de todas as perguntas.
  -- N/A (mesmo aceito) e sem resposta não pontuam: questionário quase todo N/A não sustenta nota.
  -- 062: N/A da pergunta de entrada aceito sai também do total (a pergunta não se aplica, confirmado).
  select jsonb_build_object('scored_weight', coalesce(sum(weight) filter (where score is not null), 0),
                            'total_weight', coalesce(sum(weight) filter (where not coalesce(gate_na, false)), 0))
    into v_cov from jsonb_to_recordset(v_items) it(weight int, score int, gate_na boolean);
  v_cov_pct := 100.0 * (v_cov ->> 'scored_weight')::numeric / nullif((v_cov ->> 'total_weight')::numeric, 0);
  v_cov := v_cov || jsonb_build_object('pct', floor(coalesce(v_cov_pct, 0))::int, 'min_pct', v_cov_min);

  -- 056: piso por domínio crítico (auditoria 3.6). Tier 1 abaixo de 25 veta; abaixo de 50, no máximo condicional A.
  select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'score', floor(score)::int,
           'effect', case when coalesce(v_v.tier, 1) = 1 and score < 25 then 'veta' else 'limita_condicional_a' end,
           'reason', case when coalesce(v_v.tier, 1) = 1 and score < 25
                          then format('Domínio crítico %s com nota %s (abaixo de 25) em fornecedor Tier 1', domain, floor(score)::int)
                          else format('Domínio crítico %s com nota %s (abaixo de 50): no máximo condicional A', domain, floor(score)::int) end)
           order by score, domain), '[]')
    into v_floors
  from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)
  where critical and score is not null and score < 50;

  -- 056: estado "inconclusivo": sem base para nota. Não aprova nem veta sozinho; pede as respostas que faltam.
  if v_exact is null then
    v_incon := v_incon || to_jsonb('Nenhuma resposta pontuável (tudo N/A ou sem resposta)'::text);
  elsif v_cov_pct < v_cov_min then
    v_incon := v_incon || to_jsonb(format('Cobertura pontuável de %s%%, abaixo do mínimo de %s%% (N/A e sem resposta não pontuam)',
                                          floor(v_cov_pct)::int, v_cov_min));
  end if;
  if coalesce(v_v.tier, 1) = 1 then
    v_incon := v_incon || coalesce((
      select jsonb_agg(to_jsonb(format('Domínio crítico %s sem resposta pontuável em fornecedor Tier 1', domain)) order by domain)
        from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean, gate_na int)
       -- 062: domínio só com N/A de entrada aceito não se aplica ao fornecedor (ex.: Privacidade só com a TP-PRI-03).
       where critical and score is null and gate_na < total), '[]');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('code', b.id, 'title', it.title, 'reason', b.reason, 'answer', it.answer, 'review', it.review) order by b.id), '[]')
    into v_blockers
  from public.score_blockers b
  join jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) on it.code = b.id
  where b.active
    -- 053: regra única (control_fails); N/A em bloqueio aplicável (dado antigo, antes da trava) também falha.
    -- 061 (U2): N/A vindo da pergunta de entrada ("Não") com parecer "N/A aceito" não aciona o bloqueio.
    and (public.control_fails(it.answer, it.review)
         or (it.answer = 'na' and not public.gate_na_accepted(p_assessment, it.position, it.review)))
    and (b.tier_max is null or coalesce(v_v.tier, 1) <= b.tier_max)
    and (not b.only_sensitive or v_v.t_data_type = 'sensivel');

  -- 054 (C1.3): bloqueio aplicável que não está no questionário = "não avaliado"; não aprova.
  v_blockers := v_blockers || coalesce((
    select jsonb_agg(jsonb_build_object('code', b.id, 'title', coalesce(c.title, b.id),
             'reason', 'Não avaliado: o controle de bloqueio não está no questionário. ' || b.reason,
             'answer', null, 'review', null, 'missing', true) order by b.id)
      from public.score_blockers b
      left join public.controls c on c.code = b.id
     where b.active
       and (b.tier_max is null or coalesce(v_v.tier, 1) <= b.tier_max)
       and (not b.only_sensitive or v_v.t_data_type = 'sensivel')
       and not exists (select 1 from jsonb_to_recordset(v_items) it(code text) where it.code = b.id)), '[]');

  -- 056: ordem da régua: bloqueio > piso que veta > inconclusivo > faixa > piso que limita > confiança.
  if jsonb_array_length(v_blockers) > 0 then
    v_verdict := 'vetado';
  elsif exists (select 1 from jsonb_array_elements(v_floors) f where f ->> 'effect' = 'veta') then
    v_verdict := 'vetado';
  elsif jsonb_array_length(v_incon) > 0 then
    v_verdict := 'inconclusivo';
  else
    select id into v_verdict from public.score_verdicts where min_score <= v_exact order by min_score desc limit 1;
    if jsonb_array_length(v_floors) > 0 and v_verdict in ('aprovado', 'condicional_b') then
      v_verdict := 'condicional_a';
    end if;
  end if;

  select jsonb_build_object(
           'with_evidence', count(*) filter (where answer in ('sim', 'parcial')),
           'comprova',      count(*) filter (where answer in ('sim', 'parcial') and review = 'comprova'),
           'so_declara',    count(*) filter (where answer in ('sim', 'parcial') and review = 'so_declara'),
           'insuficiente',  count(*) filter (where answer in ('sim', 'parcial') and review = 'insuficiente'),
           'contradiz',     count(*) filter (where answer in ('sim', 'parcial') and review = 'contradiz'),
           'nao_revisada',  count(*) filter (where answer in ('sim', 'parcial') and review is null))
    into v_ev from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int);
  v_pct := case when (v_ev ->> 'with_evidence')::int > 0
                then floor(100.0 * (v_ev ->> 'comprova')::int / (v_ev ->> 'with_evidence')::int)::int end;
  -- 053: confiança baixa (evidência que comprova abaixo do mínimo) limita o veredito a condicional B.
  -- Punição dupla intencional com o desconto da C1.4: um pune a nota, o outro o grau de certeza.
  if v_verdict = 'aprovado' and v_pct is not null and v_pct < v_min_pct then
    v_verdict := 'condicional_b';
  end if;

  -- Outside-in view (migration 017): latest external scan up to the
  -- assessment close (or now), and declared x observed divergences.
  select * into v_ext from public.external_scans
   where vendor_id = v_a.vendor_id and scanned_at <= coalesce(v_a.closed_at, now()) + interval '30 days'
   order by scanned_at desc limit 1;
  if v_ext.id is not null then
    if exists (select 1 from jsonb_to_recordset(v_items) it(code text, answer text)
               where it.code = 'TP-CRI-01' and it.answer in ('sim', 'parcial')) and coalesce(v_ext.score_tls, 100) < 50 then
      v_div := v_div || jsonb_build_object('code', 'TP-CRI-01', 'title',
        'Declara criptografia em trânsito, mas o HTTPS do domínio está fraco ou indisponível', 'external', v_ext.score_tls);
    end if;
    if exists (select 1 from jsonb_to_recordset(v_items) it(code text, answer text)
               where it.code = 'TP-VUL-01' and it.answer = 'sim') and coalesce(v_ext.score_headers, 100) < 50 then
      v_div := v_div || jsonb_build_object('code', 'TP-VUL-01', 'title',
        'Declara gestão de vulnerabilidades, mas faltam cabeçalhos de segurança básicos no site', 'external', v_ext.score_headers);
    end if;
    if v_grade in ('A', 'B') and v_ext.grade in ('D', 'E') then
      v_div := v_div || jsonb_build_object('code', null, 'title',
        format('Nota alta por dentro (%s) e baixa por fora (%s): pedir diligência adicional', v_grade, v_ext.grade), 'external', v_ext.score_total);
    end if;
  end if;

  v_res := jsonb_build_object(
    'assessment_id', v_a.id,
    'vendor_id', v_a.vendor_id,
    'status', v_a.status,
    'closed_at', v_a.closed_at,
    'tier', v_v.tier,
    'is_critical', v_v.is_critical,
    'final_score', v_final,
    'final_score_exact', round(v_exact, 2),
    'security_score', v_sec,
    'privacy_score', v_priv,
    'grade', v_grade,
    'computed_verdict', v_verdict,
    'blockers', v_blockers,
    'domain_floors', v_floors,
    'scoring_coverage', v_cov,
    'inconclusive_reasons', v_incon,
    'evidence', v_ev || jsonb_build_object('pct', v_pct, 'min_pct', v_min_pct),
    'confidence', case when v_pct is null then null when v_pct >= v_min_pct then 'alta' else 'baixa' end,
    'domains', (select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'dimension', dimension, 'weight', weight,
                  'score', floor(score)::int, 'scored', scored, 'total', total, 'critical', critical,
                  'gate_na', gate_na) order by weight desc, domain), '[]') from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean, gate_na int)), -- 062: N/A de entrada aceito por domínio
    'gaps', (select coalesce(jsonb_agg(g), '[]') from (
               select jsonb_build_object('position', position, 'code', code, 'title', title, 'domain', domain,
                        'weight', weight, 'answer', answer, 'review', review, 'score', score) g
               from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) where score is not null and score < 100
               order by score, weight desc, position limit 5) x),
    'coverage', (select coalesce(jsonb_agg(jsonb_build_object('code', f.code, 'name', f.name, 'total', f.total,
                    'covered', f.covered, 'met', f.met) order by f.code), '[]')
                 from (select fw.code, fw.name, count(r.id)::int total,
                              count(r.id) filter (where r.id = any (cov.all_req))::int covered,
                              count(r.id) filter (where r.id = any (cov.met_req))::int met
                       from public.frameworks fw
                       join public.framework_requirements r on r.framework_id = fw.id,
                       lateral (select coalesce(array_agg(distinct x), '{}') all_req,
                                       coalesce(array_agg(distinct x) filter (where it.score = 100), '{}') met_req
                                from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int), unnest(it.requirement_ids) x) cov
                       where fw.id = any (v_q.framework_ids)
                       group by fw.id) f),
    'findings', (select jsonb_build_object(
                   'open', count(*) filter (where status not in ('encerrado', 'descartado')),
                   'critico', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'critico'),
                   'alto', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'alto'),
                   'medio', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'medio'),
                   'baixo', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'baixo'))
                 from public.findings where vendor_id = v_a.vendor_id),
    'risk', (select jsonb_build_object(
               'open', count(*),
               'max_residual', max(residual_score),
               'level', case when max(residual_score) >= 20 then 'critico' when max(residual_score) >= 10 then 'alto'
                             when max(residual_score) >= 5 then 'medio' when max(residual_score) >= 1 then 'baixo' end)
             from public.vendor_risks where vendor_id = v_a.vendor_id and status <> 'encerrado'),
    'external', case when v_ext.id is null then null else jsonb_build_object(
      'scan_id', v_ext.id, 'domain', v_ext.domain, 'scanned_at', v_ext.scanned_at, 'score', v_ext.score_total,
      'grade', v_ext.grade, 'findings', jsonb_array_length(v_ext.findings)) end,
    'divergences', v_div,
    'config', jsonb_build_object(
      'rule_version', public.scorecard_rule_version(),
      'sim_sem_evidencia_score', v_sim_disc,
      'coverage_min_pct', v_cov_min,
      'critical_domains', (select coalesce(jsonb_agg(id order by id), '[]') from public.score_domains where critical),
      'domains', (select jsonb_object_agg(id, jsonb_build_object('weight', weight, 'dimension', dimension)) from public.score_domains),
      'grades', (select jsonb_object_agg(id, min_score) from public.score_grades),
      'verdicts', (select jsonb_object_agg(id, jsonb_build_object('min', min_score, 'label', label, 'rank', rank, 'requires_plan', requires_plan)) from public.score_verdicts))
  );
  return v_res;
end;
$function$;

-- ================================================================================================
-- G-10: decide_vendor exige MFA logo na entrada; remediation_actions_guard usa o caminho confiável da 063
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.decide_vendor(p_assessment uuid, p_verdict text, p_justification text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not (public.has_mfa() and coalesce(public.app_role() = 'analyst', false)) then  -- 051: admin fora; 072: MFA na entrada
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
  -- 056 (C1.4): inconclusivo não tem nota que sustente aprovação; só cabe vetado até a reavaliação.
  if v_computed = 'inconclusivo' and p_verdict <> 'vetado' then
    raise exception 'Avaliação inconclusiva: %. Devolva ao fornecedor para completar as respostas (ou registre vetado)',
      (select string_agg(x, '; ') from jsonb_array_elements_text(v_snap -> 'inconclusive_reasons') x);
  end if;
  select rank into v_rank_c from public.score_verdicts where id = v_computed;
  v_rank_c := coalesce(v_rank_c, (select max(rank) from public.score_verdicts));  -- inconclusivo conta como o mais restrito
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
                                       verdict, is_exception, justification, status, decided_by, rule_version)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid(), v_snap -> 'config' ->> 'rule_version')
  returning id into v_id;

  if not v_exc then
    perform public.decision_activate(v_id);
  end if;
  return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.remediation_actions_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if not private.trusted_backend() and new.due_date < v_today then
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

  if private.trusted_backend() then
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
$function$;

-- ================================================================================================
-- G-08 e G-11: data de Brasília em toda regra de prazo; mudança de tier nunca adia a reavaliação
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.approve_vendor_decision(p_decision uuid, p_approve boolean, p_note text, p_valid_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_d        public.vendor_decisions%rowtype;
  v_note     text := btrim(coalesce(p_note, ''));
  v_critical boolean;
  v_role     text := public.app_role();
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and v_role in ('ciso', 'committee'), false) then
    raise exception 'Só CISO ou comitê aprova exceção ao veredito';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision for update;
  if not found or v_d.status <> 'pendente' then
    raise exception 'Esta decisão não está pendente';
  end if;
  select is_critical into v_critical from public.vendors where id = v_d.vendor_id;
  if coalesce(v_critical, false) and v_role <> 'committee' then
    raise exception 'Só o comitê aprova exceção de fornecedor crítico';
  end if;
  if v_d.decided_by = auth.uid() then
    raise exception 'Segregação de funções: quem decidiu não aprova a própria exceção';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  if p_approve and (p_valid_until is null or p_valid_until <= (now() at time zone 'America/Sao_Paulo')::date
                    or p_valid_until > ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date) then
    raise exception 'Validade da exceção obrigatória: entre amanhã e 12 meses';
  end if;
  update public.vendor_decisions
     set approved_by = auth.uid(), approved_at = now(), approval_note = left(v_note, 1000),
         exception_valid_until = case when p_approve then p_valid_until end,
         status = case when p_approve then status else 'recusada' end
   where id = p_decision;
  if p_approve then
    perform public.decision_activate(p_decision);
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.assessments_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_q public.questionnaires%rowtype;
begin
  select * into v_q from public.questionnaires where id = new.questionnaire_id;
  if v_q.vendor_id is not null and v_q.vendor_id <> new.vendor_id then
    raise exception 'O questionário foi montado para outro fornecedor';
  end if;
  new.is_demo := coalesce((select is_demo from public.vendors where id = new.vendor_id), false);
  -- 054 (C1.3): vale também para questionário genérico (sem fornecedor). Trava ao criar a avaliação
  -- ou trocar o questionário; avaliação que fica para trás quando o tier sobe é "desatualizada" (052).
  if (tg_op = 'INSERT' or new.questionnaire_id is distinct from old.questionnaire_id) and v_q.tier is not null
     and exists (select 1 from public.vendors v where v.id = new.vendor_id and v.tier is not null and v.tier < v_q.tier) then
    raise exception 'Questionário de Tier % não serve para fornecedor Tier %: monte um questionário do tier do fornecedor',
      v_q.tier, (select v.tier from public.vendors v where v.id = new.vendor_id);
  end if;
  if tg_op = 'INSERT' and not private.trusted_backend() then
    new.status := 'rascunho';
    new.token_hash := null;
    new.token_expires_at := null;
    new.created_by := auth.uid();
    if new.due_date < (now() at time zone 'America/Sao_Paulo')::date + 3 then
      raise exception 'Prazo mínimo de 3 dias para o fornecedor responder';
    end if;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.contact_open_assessment(p_assessment uuid)
 RETURNS assessments
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.* from public.assessments a
  where a.id = p_assessment
    and a.vendor_id = (public.current_vendor_contact()).vendor_id
    and a.status in ('enviado', 'em_andamento')
    and a.due_date >= (now() at time zone 'America/Sao_Paulo')::date;
$function$;
CREATE OR REPLACE FUNCTION public.decision_activate(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid;
  v_tier   smallint;
  v_next   date;
begin
  select d.vendor_id, v.tier into v_vendor, v_tier
    from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
   where d.id = p_id;
  v_next := (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 when 3 then 36 else 12 end);
  update public.vendor_decisions d set status = 'substituida'
   where d.vendor_id = v_vendor and d.status = 'vigente' and d.id <> p_id;
  update public.vendor_decisions
     set status = 'vigente',
         valid_until = case when is_exception then least(exception_valid_until, v_next) else v_next end
   where id = p_id;
  update public.vendors set next_review_at = v_next where id = v_vendor;
end;
$function$;
CREATE OR REPLACE FUNCTION public.expire_vendor_decisions(p_assessment uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.vendor_decisions set status = 'vencida'
   where assessment_id = p_assessment and status = 'vigente' and is_exception
     and exception_valid_until < (now() at time zone 'America/Sao_Paulo')::date;
$function$;
CREATE OR REPLACE FUNCTION public.expire_vendor_decisions_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_n integer;
begin
  update public.vendor_decisions set status = 'vencida'
   where status = 'vigente' and valid_until < (now() at time zone 'America/Sao_Paulo')::date;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
CREATE OR REPLACE FUNCTION public.extend_assessment(p_assessment uuid, p_due date, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode prorrogar';
  end if;
  if coalesce(char_length(trim(p_reason)), 0) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para prorrogar';
  end if;
  if p_due is null or p_due <= (now() at time zone 'America/Sao_Paulo')::date or p_due > (now() at time zone 'America/Sao_Paulo')::date + 180 then
    raise exception 'Novo prazo deve ser futuro e em até 180 dias';
  end if;
  update public.assessments
     set due_date = p_due,
         token_expires_at = case when token_hash is not null then (p_due + 1)::timestamptz end,
         status_reason = 'Prorrogado: ' || trim(p_reason)
   where id = p_assessment and status in ('rascunho', 'enviado', 'em_andamento');
  if not found then
    raise exception 'Esta avaliação não pode ser prorrogada no status atual';
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.risk_acceptances_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_risk     public.vendor_risks%rowtype;
  v_crit     boolean;
  v_months   int;
  v_appetite smallint;
begin
  -- Internal status changes made by the approval flow.
  if tg_op = 'UPDATE' and coalesce(private.op_get('app.approval_flow'), 'off') = 'on' then
    if new.risk_id <> old.risk_id or new.justification <> old.justification
       or new.valid_until <> old.valid_until or new.required_levels <> old.required_levels
       or new.above_appetite <> old.above_appetite then
      raise exception 'Só o status do aceite pode mudar no fluxo de aprovação';
    end if;
    return new;
  end if;

  -- SQL Editor (no JWT, database owner): trusted admin path used by the demo seed.
  if private.trusted_backend() then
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

  if new.valid_until <= (now() at time zone 'America/Sao_Paulo')::date or new.valid_until > ((now() at time zone 'America/Sao_Paulo')::date + make_interval(months => v_months))::date then
    raise exception 'Validade do aceite deve ser futura e de no máximo % meses para este nível de risco', v_months;
  end if;

  new.status := 'pendente';
  new.requested_by := auth.uid();
  new.decided_by := null;
  new.decided_at := null;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.send_assessment(p_assessment uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_a public.assessments%rowtype;
  v_token text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode enviar avaliação';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if v_a.id is null or v_a.status not in ('rascunho', 'enviado', 'em_andamento') then
    raise exception 'Esta avaliação não pode ser enviada no status atual';
  end if;
  if v_a.due_date < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Prazo vencido: prorrogue antes de reenviar';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.assessments
     set token_hash = sha256(convert_to(v_token, 'UTF8')),
         token_expires_at = (due_date + 1)::timestamptz,
         link_version = link_version + 1,
         status = case when status = 'rascunho' then 'enviado' else status end,
         sent_at = now()
   where id = p_assessment;
  return v_token;
end;
$function$;
CREATE OR REPLACE FUNCTION public.vendor_assessment_open(p_assessment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'editable', v_a.status in ('enviado', 'em_andamento') and v_a.due_date >= (now() at time zone 'America/Sao_Paulo')::date,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint, 'mandatory', i.mandatory_effect is not null,
                 'rationale', (select m.rationale from public.mandatory_controls m
                                where m.control_id = i.control_id and m.status = 'aprovado'
                                  and i.mandatory_effect is not null),
                 'na_allowed', public.item_accepts_na(v_a.id, i.position),
                 'gate_question', i.gate_question, 'detail_label', i.detail_label) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification,
                 'gate_answer', x.gate_answer, 'detail', x.detail)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id),
    'integration', public.vendor_integration(),
    'files', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'position', f.position, 'file_name', f.file_name, 'size_bytes', f.size_bytes,
                 'sha256', f.sha256, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
              from public.answer_evidence_files f where f.assessment_id = v_a.id)
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.vendor_has_valid_decision(p_vendor uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.vendor_decisions
     where vendor_id = p_vendor and status = 'vigente' and verdict <> 'vetado'
       and valid_until >= (now() at time zone 'America/Sao_Paulo')::date);
$function$;
CREATE OR REPLACE FUNCTION public.vendor_open_assessment(p_assessment uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c     public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_token text;
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.assessments
     set token_hash = sha256(convert_to(v_token, 'UTF8')),
         token_expires_at = (due_date + 1)::timestamptz,
         link_version = link_version + 1
   where id = p_assessment and vendor_id = v_c.vendor_id
     and status in ('enviado', 'em_andamento') and due_date >= (now() at time zone 'America/Sao_Paulo')::date;
  if not found then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  return v_token;
end;
$function$;
CREATE OR REPLACE FUNCTION public.vendors_compute()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  elsif private.op_get('tprm.vendor_integration') is distinct from 'on' then
    new.integration_answer_vendor := null;
    new.integration_vendor_at := null;
  end if;
  if private.op_get('tprm.vendor_integration') = 'on' and tg_op = 'UPDATE' then
    -- Only vendor_set_integration() reaches here; it sets the GUC locally.
    new.integration_answer_vendor := nullif(private.op_get('tprm.vendor_integration_answer'), '');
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
    new.next_review_at := (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 else 36 end);
    -- 072 (G-08): mudança de cadastro nunca adia uma reavaliação já marcada; só antecipa
    if tg_op = 'UPDATE' and old.next_review_at is not null then
      new.next_review_at := least(old.next_review_at, new.next_review_at);
    end if;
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
$function$;
CREATE OR REPLACE FUNCTION public.vendor_set_integration(p_answer text, p_scenarios text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts;
begin
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    raise exception 'Acesso negado';
  end if;
  if p_answer not in ('sim', 'nao', 'nao_sei') then
    raise exception 'Resposta inválida';
  end if;
  if not exists (select 1 from public.assessments a
                  where a.vendor_id = v_c.vendor_id and a.status in ('enviado', 'em_andamento')
                    and a.due_date >= (now() at time zone 'America/Sao_Paulo')::date) then  -- 072 (G-08): questionário vencido não muda o cadastro
    raise exception 'Não há questionário aberto para este fornecedor';
  end if;
  perform private.op_set('tprm.vendor_integration', 'on', true);
  perform private.op_set('tprm.vendor_integration_answer', p_answer, true);
  -- Scenarios declared by the vendor are added to the analyst's, never removed.
  update public.vendors
     set integration_scenarios = case when p_answer = 'sim'
           then (select coalesce(array_agg(distinct s), '{}') from unnest(integration_scenarios || coalesce(p_scenarios, '{}')) s)
           else integration_scenarios end
   where id = v_c.vendor_id;
  perform private.op_set('tprm.vendor_integration', 'off', true);
end;
$function$;

-- ================================================================================================
-- G-04: queda medida contra a linha de base (residual da criação ou da última aprovação de CISO/comitê)
-- ================================================================================================

alter table public.vendor_risks add column if not exists residual_baseline smallint, add column if not exists inherent_baseline smallint;
comment on column public.vendor_risks.residual_baseline is 'Maior residual desde a criação ou a última queda aprovada por CISO/comitê (072, G-04). Só o banco grava.';
comment on column public.vendor_risks.inherent_baseline is 'Maior inerente desde a criação ou a última queda aprovada por CISO/comitê (072, G-04). Só o banco grava.';
alter table public.findings add column if not exists severity_baseline text;
comment on column public.findings.severity_baseline is 'Maior severidade desde a criação ou a última decisão de CISO/comitê (072, G-04). Só o banco grava.';

create or replace function public.vendor_risks_baseline()
 returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  -- 072 (G-04): a linha de base sobe com o pico e só desce quando CISO ou comitê aprovam a queda.
  if tg_op = 'INSERT' or private.op_get('app.risk_baseline_reset') = 'on' then
    new.residual_baseline := new.residual_likelihood * new.residual_impact;
    new.inherent_baseline := new.likelihood * new.impact;
  else
    new.residual_baseline := greatest(coalesce(old.residual_baseline, 0), new.residual_likelihood * new.residual_impact);
    new.inherent_baseline := greatest(coalesce(old.inherent_baseline, 0), new.likelihood * new.impact);
  end if;
  return new;
end;
$function$;
drop trigger if exists vendor_risks_baseline on public.vendor_risks;
create trigger vendor_risks_baseline before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_baseline();
-- Linha de base inicial = valor de hoje (o gatilho acima calcula a partir do valor atual).
update public.vendor_risks set residual_baseline = null;
CREATE OR REPLACE FUNCTION public.review_risk(p_risk uuid, p_res_likelihood integer, p_res_impact integer, p_tgt_likelihood integer, p_tgt_impact integer, p_tgt_date date, p_note text, p_likelihood integer DEFAULT NULL::integer, p_impact integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_response text DEFAULT NULL::text)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r   public.vendor_risks%rowtype;
  v_l   int;
  v_i   int;
  v_cat text;
  v_rsp text;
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
  select * into v_r from public.vendor_risks where id = p_risk;
  if not found or v_r.status = 'encerrado' or (v_r.vendor_id is not null and not public.can_see_vendor(v_r.vendor_id)) then
    raise exception 'Este risco não pode ser revisado';
  end if;
  v_l := coalesce(p_likelihood, v_r.likelihood);
  v_i := coalesce(p_impact, v_r.impact);
  v_cat := coalesce(p_category, v_r.category);
  v_rsp := coalesce(p_response, v_r.response);
  -- Aceitar o risco tem fluxo próprio (risk_acceptances, com alçada): a revisão não troca para 'aceitar'.
  if v_rsp = 'aceitar' and v_r.response <> 'aceitar' then
    raise exception 'Revisão de risco: para aceitar o risco use o fluxo de aceite (com alçada)';
  end if;
  if p_res_likelihood > v_l or p_res_impact > v_i then
    raise exception 'Revisão de risco: o residual não pode ser maior que o inerente';
  end if;

  -- 072 (G-04): compara com a linha de base (pico desde a última aprovação), não só com o valor atual,
  -- e troca de categoria com residual acima do apetite ou com aceite aberto também pede CISO ou comitê.
  if public.risk_big_drop(v_r.residual_likelihood * v_r.residual_impact, p_res_likelihood * p_res_impact)
     or public.risk_big_drop(v_r.likelihood * v_r.impact, v_l * v_i)
     or public.risk_big_drop(coalesce(v_r.residual_baseline, v_r.residual_likelihood * v_r.residual_impact), p_res_likelihood * p_res_impact)
     or public.risk_big_drop(coalesce(v_r.inherent_baseline, v_r.likelihood * v_r.impact), v_l * v_i)
     or (v_cat is distinct from v_r.category and (
           v_r.residual_likelihood * v_r.residual_impact > coalesce(public.appetite_for(v_r.category), 0)
           or exists (select 1 from public.risk_acceptances ra where ra.risk_id = p_risk and ra.status in ('pendente', 'aprovado')))) then
    if exists (select 1 from public.risk_review_requests where risk_id = p_risk and status = 'pendente') then
      raise exception 'Revisão de risco: já existe um pedido de queda grande aguardando CISO ou comitê';
    end if;
    insert into public.risk_review_requests (risk_id, likelihood, impact, res_likelihood, res_impact, tgt_likelihood, tgt_impact,
                                             tgt_date, category, response, before_inherent, before_residual, note, requested_by)
    values (p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact, p_tgt_date, v_cat, v_rsp,
            v_r.likelihood * v_r.impact, v_r.residual_likelihood * v_r.residual_impact, left(btrim(p_note), 1000), auth.uid());
    return null;  -- pendente: nada muda até a segunda pessoa aprovar
  end if;

  return public.risk_review_apply(p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact,
                                  p_tgt_date, v_cat, v_rsp, p_note, auth.uid());
end;
$function$;
CREATE OR REPLACE FUNCTION public.approve_risk_review(p_request uuid, p_approve boolean, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_q    public.risk_review_requests%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() in ('ciso', 'committee'), false)) then
    raise exception 'Revisão de risco: só CISO ou comitê, com MFA, aprova queda grande do risco';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  select * into v_q from public.risk_review_requests where id = p_request for update;
  if not found or v_q.status <> 'pendente' then
    raise exception 'Revisão de risco: o pedido não existe ou já foi decidido';
  end if;
  if not exists (select 1 from public.vendor_risks r where r.id = v_q.risk_id
                  and (r.vendor_id is null or public.can_see_vendor(r.vendor_id))) then
    raise exception 'Revisão de risco: o pedido não existe ou já foi decidido';
  end if;
  if v_q.requested_by = auth.uid() then
    raise exception 'Revisão de risco: quem pediu a queda não aprova o próprio pedido';
  end if;
  update public.risk_review_requests
     set status = case when p_approve then 'aprovada' else 'recusada' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
   where id = p_request;
  if p_approve then
    perform private.op_set('app.risk_baseline_reset', 'on', true);  -- 072: a queda aprovada vira a nova linha de base
    perform public.risk_review_apply(v_q.risk_id, v_q.likelihood, v_q.impact, v_q.res_likelihood, v_q.res_impact,
                                     v_q.tgt_likelihood, v_q.tgt_impact, v_q.tgt_date, v_q.category, v_q.response,
                                     v_q.note || ' (queda aprovada: ' || left(v_note, 200) || ')', v_q.requested_by);
    perform private.op_set('app.risk_baseline_reset', 'off', true);
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.findings_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    new.severity_baseline := new.severity;  -- 072 (G-04)
    return new;
  end if;

  -- 072 (G-04): a linha de base da severidade sobe com o pico e só muda para baixo por decisão de CISO ou comitê.
  if private.op_get('app.finding_baseline_reset') = 'on' then
    new.severity_baseline := new.severity;
  else
    new.severity_baseline := (array['baixo', 'medio', 'alto', 'critico'])[greatest(
      coalesce(array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity_baseline), 0),
      array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity))];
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
     and coalesce(private.op_get('app.finding_extend'), 'off') <> 'on' then
    raise exception 'Prazo do achado só muda por prorrogação com justificativa';
  end if;

  v_closed_old := old.status in ('encerrado', 'descartado');
  v_closed_new := new.status in ('encerrado', 'descartado');

  if v_closed_new and new.status is distinct from old.status then
    if coalesce(char_length(btrim(new.closure_note)), 0) < 10 then
      raise exception 'Informe como o achado foi corrigido ou por que foi descartado (mínimo 10 caracteres)';
    end if;
    if not private.trusted_backend() then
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
$function$;
CREATE OR REPLACE FUNCTION public.findings_severity_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_old int := array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity);
  v_new int := array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity);
begin
  if current_user <> 'authenticated' or private.trusted_backend() then
    return new;
  end if;
  if new.is_blocker is distinct from old.is_blocker or new.review is distinct from old.review then
    raise exception 'Achado de bloqueio: marca e parecer de origem são gravados pelo banco';
  end if;
  if old.is_blocker and v_new < v_old then
    raise exception 'Achado de bloqueio: só CISO ou comitê rebaixa a severidade';
  end if;
  if v_new < v_old - 1
     or v_new < coalesce(array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity_baseline), v_old) - 1 then
    -- 072 (G-04): conta a queda desde a linha de base, para não rebaixar em degraus
    raise exception 'Achado: rebaixar mais de um nível de severidade pede CISO ou comitê';
  end if;
  if old.is_blocker and new.status = 'descartado' and old.status <> 'descartado' then
    raise exception 'Achado de bloqueio: só CISO ou comitê descarta';
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.decide_finding_exception(p_finding uuid, p_severity text, p_discard boolean, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_f    public.findings%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() in ('ciso', 'committee'), false)) then
    raise exception 'Achado de bloqueio: só CISO ou comitê, com MFA, rebaixa ou descarta';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para mudar a severidade do achado';
  end if;
  select * into v_f from public.findings where id = p_finding for update;
  if not found or not public.can_see_vendor(v_f.vendor_id) or v_f.status in ('encerrado', 'descartado') then
    raise exception 'Achado: não encontrado ou já fechado';
  end if;
  if coalesce(p_discard, false) then
    update public.findings set status = 'descartado', closure_note = left(v_note, 1000) where id = p_finding;
  else
    if p_severity is null or p_severity not in ('baixo', 'medio', 'alto', 'critico') or p_severity = v_f.severity then
      raise exception 'Achado: escolha uma severidade diferente da atual';
    end if;
    perform private.op_set('app.finding_baseline_reset', 'on', true);  -- 072: decisão da alçada vira a nova linha de base
    update public.findings set severity = p_severity, severity_reason = left(v_note, 500) where id = p_finding;
    perform private.op_set('app.finding_baseline_reset', 'off', true);
  end if;
end;
$function$;

update public.findings set severity_baseline = severity where severity_baseline is null;

-- ================================================================================================
-- Trava dos controles (achado da retestagem): peso e ativo da biblioteca, de bloqueio ou de obrigatório só mudam dentro da aprovação do modelo, para todos os papéis
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.controls_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- 072: a mesma trava da 068 vale para peso e "ativo" de controle que entra na nota, inclusive pelo SQL Editor.
  if tg_op = 'UPDATE'
     and (new.weight is distinct from old.weight or new.active is distinct from old.active)
     and (old.origin = 'biblioteca'
          or exists (select 1 from public.score_blockers b where b.id = old.code)
          or exists (select 1 from public.mandatory_controls m where m.control_id = old.id and m.status in ('proposto', 'aprovado')))
     and private.op_get('app.model_change') is null then
    raise exception 'Modelo do scorecard: mudança direta bloqueada (controls: peso e ativo). Muda só por migração revisada que liga a marca de operação do modelo';
  end if;
  if private.trusted_backend() then
    return new; -- SQL Editor / library load
  end if;
  if tg_op = 'INSERT' then
    new.origin := 'customizado';
    new.created_by := auth.uid();
    return new;
  end if;
  if old.origin = 'biblioteca' and (
       new.code <> old.code or new.domain <> old.domain or new.title <> old.title or new.question <> old.question
       or new.evidence_hint is distinct from old.evidence_hint or new.depth <> old.depth
       or new.solution_types is distinct from old.solution_types or new.origin <> old.origin) then
    raise exception 'Controle da biblioteca: o texto não muda. Crie um controle próprio para outro texto';
  end if;
  -- 051: peso e "ativo" mudam a nota e o que entra no questionário (regra do modelo).
  if new.weight is distinct from old.weight or new.active is distinct from old.active then
    if old.origin = 'biblioteca' then
      raise exception 'Peso e ativo de controle da biblioteca fazem parte do modelo da nota: mudam só pela versão aprovada do modelo';
    end if;
    if exists (select 1 from public.score_blockers b where b.id = old.code)
       or exists (select 1 from public.mandatory_controls m
                   where m.control_id = old.id and m.status in ('proposto', 'aprovado')) then
      raise exception 'Este controle é bloqueio ou obrigatório: peso e ativo mudam só pela versão aprovada do modelo';
    end if;
  end if;
  new.origin := old.origin;
  new.created_by := old.created_by;
  return new;
end;
$function$;

-- ================================================================================================
-- G-12: trilha grava o id certo de tabelas sem coluna id
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.audit_row_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (
    auth.uid(),
    coalesce(public.app_role(), current_user::text),
    tg_op,
    tg_table_name,
    coalesce(v_after, v_before) ->> case tg_table_name when 'profiles' then 'user_id' when 'scorecard_models' then 'version'
                                                   when 'indicator_targets' then 'code' else 'id' end,
    v_before,
    v_after
  );
  return null;
end;
$function$;

-- ================================================================================================
-- G-07: funções internas fora da API; data da última revisão só para membros
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.scorecard_model_last_review()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select greatest(m.valid_from,
                  (select max(r.reviewed_at) from public.scorecard_model_reviews r where r.version = m.version))
    from public.scorecard_models m
   where m.status = 'vigente'
     and (public.is_member() or private.trusted_backend());  -- 072 (G-07)
$function$;

revoke execute on function public.appetite_for(text) from public, anon, authenticated;
revoke execute on function public.is_eligible_owner(uuid) from public, anon, authenticated;

-- ================================================================================================
-- G-01: sem TRUNCATE para os papéis da API; RLS forçado e trava de TRUNCATE nas tabelas que faltavam
-- ================================================================================================

do $$
declare r record;
begin
  for r in select c.oid::regclass as t from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('revoke truncate, references, trigger on table %s from anon, authenticated', r.t);
  end loop;
end $$;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

alter table public.processing_activities force row level security;
alter table public.processing_activity_vendors force row level security;
alter table public.ripd_screenings force row level security;

create or replace function public.block_truncate()
 returns trigger language plpgsql set search_path to '' as $function$
begin
  raise exception 'TRUNCATE bloqueado em % (apagaria linhas sem passar pela trilha)', tg_table_name;
end;
$function$;
revoke execute on function public.block_truncate() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['processing_activities', 'processing_activity_vendors', 'ripd_screenings',
                           'scorecard_models', 'scorecard_model_proposals', 'org_settings', 'access_log'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_truncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function public.block_truncate()',
                   t || '_no_truncate', t);
  end loop;
end $$;

commit;
