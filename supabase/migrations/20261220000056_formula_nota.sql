-- =====================================================================
-- TPRM Platform - Migração 056: fórmula da nota (desconto, piso por domínio, cobertura, inconclusivo)
--
--   Etapa 1b, fatia C1.4 do ROADMAP (revisão independente A1, A2 e o
--   arredondamento; auditoria 3.5 e 3.6; antiga 2.6 da D1). Regra I3-v2.4.
--
--   Problema (testado em r23_c14_formula_nota.sql):
--     * "Sim" com parecer "só declara" ou "insuficiente" valia 100, igual a
--       "Sim" comprovado (só baixava a confiança).
--     * Tier 1 sem nenhum controle de acesso (domínio = 0) ainda saía
--       aprovado, ou condicional, pela média dos outros domínios (S17).
--     * Questionário quase todo N/A, com os bloqueios em Sim, aprovava com
--       nota de 3 ou 4 perguntas (S15). Sem nenhuma resposta pontuável, saía
--       "vetado", que é uma conclusão que ninguém tirou.
--     * A nota era arredondada antes da faixa: 85,5 virava 86 e "aprovado".
--
--   Correção (prática de mercado: nota por evidência validada, eliminatório
--   por domínio crítico e "insuficiente para concluir" em vez de nota frágil):
--     1. Sim com "só declara" ou "insuficiente" vale org_settings.sim_sem_evidencia_score
--        (padrão 50). Punição dupla com a confiança baixa (053) é intencional:
--        um pune a nota, o outro o grau de certeza.
--     2. score_domains.critical marca Acesso, Incidentes, Criptografia e
--        Privacidade. Domínio crítico abaixo de 25 em Tier 1 veta; abaixo de
--        50 (qualquer tier) limita a condicional A (plano obrigatório).
--     3. Cobertura pontuável = peso com nota / peso total. Abaixo de
--        org_settings.coverage_min_pct (padrão 70), ou sem resposta pontuável,
--        ou domínio crítico sem nota em Tier 1, o veredito é "inconclusivo".
--        decide_vendor só aceita "vetado" para avaliação inconclusiva.
--     4. Faixa e conceito comparam a nota exata; a nota inteira exibida é
--        truncada (final_score) e a exata vai em final_score_exact.
--   Os dois parâmetros não têm UPDATE para ninguém (como evidence_min_pct na
--   051): mudam só por migração, até a governança do modelo (D1).
--
--   Transição: o cálculo é ao vivo, então avaliações antigas podem mudar de
--   veredito na tela; decisões já registradas guardam a foto e não mudam. A
--   versão da regra em cada decisão e o relatório das afetadas vêm na C1.5.
--
--   Teste: supabase/tests/regressao/r23_c14_formula_nota.sql (S17, S15, desconto,
--   inconclusivo, 85,5 e decisão de inconclusivo).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 055.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

create or replace function public.scorecard_rule_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'I3-v2.4'::text $$;

-- 1. Parâmetros da fórmula (sem UPDATE: mudam por migração até a D1) ----------------------------
alter table public.org_settings
  add column if not exists sim_sem_evidencia_score smallint not null default 50 check (sim_sem_evidencia_score between 0 and 100),
  add column if not exists coverage_min_pct smallint not null default 70 check (coverage_min_pct between 0 and 100);
comment on column public.org_settings.sim_sem_evidencia_score is 'C1.4: valor de "Sim" com parecer só declara ou insuficiente (0 a 100).';
comment on column public.org_settings.coverage_min_pct is 'C1.4: cobertura pontuável mínima (% do peso com nota) para a avaliação não ser inconclusiva.';

-- 2. Domínios críticos para o piso ----------------------------------------------------------------
alter table public.score_domains add column if not exists critical boolean not null default false;
comment on column public.score_domains.critical is 'C1.4: domínio crítico. Tier 1 abaixo de 25 veta; abaixo de 50, no máximo condicional A.';
update public.score_domains set critical = (id in ('acesso', 'incidentes', 'criptografia', 'privacidade'));

-- 3. Nota (corpo da 054, mais desconto, piso, cobertura, inconclusivo e sem arredondar) -----------
create or replace function public.scorecard_compute(p_assessment uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
                         else 0 end)), '[]')
    into v_items
  from public.questionnaire_items i
  left join public.assessment_answers a on a.assessment_id = p_assessment and a.position = i.position
  left join public.answer_reviews r on r.assessment_id = p_assessment and r.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id;

  select coalesce(jsonb_agg(jsonb_build_object('domain', x.domain, 'dimension', x.dimension, 'weight', x.weight,
           'score', x.score, 'scored', x.scored, 'total', x.total, 'critical', x.critical)), '[]')
    into v_domains
  from (select it.domain, coalesce(d.dimension, 'seguranca') dimension, coalesce(d.weight, 0) weight, coalesce(d.critical, false) critical,
               sum(it.score * it.weight)::numeric / nullif(sum(it.weight) filter (where it.score is not null), 0) score,
               count(it.score)::int scored, count(*)::int total
        from jsonb_to_recordset(v_items) it(domain text, weight int, score int)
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
  select jsonb_build_object('scored_weight', coalesce(sum(weight) filter (where score is not null), 0),
                            'total_weight', coalesce(sum(weight), 0))
    into v_cov from jsonb_to_recordset(v_items) it(weight int, score int);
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
        from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)
       where critical and score is null), '[]');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('code', b.id, 'title', it.title, 'reason', b.reason, 'answer', it.answer, 'review', it.review) order by b.id), '[]')
    into v_blockers
  from public.score_blockers b
  join jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) on it.code = b.id
  where b.active
    -- 053: regra única (control_fails); N/A em bloqueio aplicável (dado antigo, antes da trava) também falha.
    and (public.control_fails(it.answer, it.review) or it.answer = 'na')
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
                then round(100.0 * (v_ev ->> 'comprova')::int / (v_ev ->> 'with_evidence')::int)::int end;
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
                  'score', floor(score)::int, 'scored', scored, 'total', total, 'critical', critical) order by weight desc, domain), '[]') from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)),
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
$$;

revoke all on function public.scorecard_compute(uuid) from public, anon, authenticated;

-- 4. Decisão: inconclusivo só aceita vetado (corpo da 052, mais a trava) -------------------------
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

commit;
