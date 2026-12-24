-- UX-17h4 (página 35 do desenho): o comitê vê o efeito da proposta antes de aprovar.
-- O cálculo da nota (corpo da 072, sem mudar regra) passa a receber o modelo como parâmetro. A nota de
-- verdade usa o modelo em uso; a simulação usa o modelo proposto. É a mesma função para as duas, então
-- a prévia não pode divergir do que vai valer depois da aprovação.
-- Bloqueios seguem lidos da tabela: a proposta não os altera (067).

CREATE OR REPLACE FUNCTION private.scorecard_compute_with(p_assessment uuid, p_cfg jsonb)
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
  -- 093: pesos, faixas e parâmetros vêm do modelo recebido, e não das tabelas.
  v_min_pct := (p_cfg -> 'params' ->> 'evidence_min_pct')::int;
  v_sim_disc := (p_cfg -> 'params' ->> 'sim_sem_evidencia_score')::int;
  v_cov_min := (p_cfg -> 'params' ->> 'coverage_min_pct')::int;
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
        left join (select e.key as id, (e.value ->> 'weight')::int as weight, e.value ->> 'dimension' as dimension, coalesce((e.value ->> 'critical')::boolean, false) as critical from jsonb_each(p_cfg -> 'domains') e) d on d.id = it.domain
        group by it.domain, d.dimension, d.weight, d.critical) x;

  -- 056: sem arredondar. A nota exata decide faixa e conceito; a nota inteira exibida é truncada
  -- (85,9 aparece 85), para o número na tela nunca parecer acima da faixa que ele não atingiu.
  select sum(score * weight) / nullif(sum(weight), 0) into v_exact from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0;
  v_final := floor(v_exact)::int;
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_sec from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'seguranca';
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_priv from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'privacidade';

  select id into v_grade from (select e.key as id, (e.value #>> '{}')::int as min_score from jsonb_each(p_cfg -> 'grades') e) sg where min_score <= coalesce(v_exact, 0) order by min_score desc limit 1;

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
    select id into v_verdict from (select e.key as id, (e.value ->> 'min_score')::int as min_score from jsonb_each(p_cfg -> 'verdicts') e) sv where min_score <= v_exact order by min_score desc limit 1;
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
      'critical_domains', (select coalesce(jsonb_agg(id order by id), '[]') from (select e.key as id, (e.value ->> 'weight')::int as weight, e.value ->> 'dimension' as dimension, coalesce((e.value ->> 'critical')::boolean, false) as critical from jsonb_each(p_cfg -> 'domains') e) sd where critical),
      'domains', (select jsonb_object_agg(id, jsonb_build_object('weight', weight, 'dimension', dimension)) from (select e.key as id, (e.value ->> 'weight')::int as weight, e.value ->> 'dimension' as dimension, coalesce((e.value ->> 'critical')::boolean, false) as critical from jsonb_each(p_cfg -> 'domains') e) sd),
      'grades', (select jsonb_object_agg(id, min_score) from (select e.key as id, (e.value #>> '{}')::int as min_score from jsonb_each(p_cfg -> 'grades') e) sg),
      'verdicts', (select jsonb_object_agg(sv.id, jsonb_build_object('min', (p_cfg -> 'verdicts' -> sv.id ->> 'min_score')::int, 'label', sv.label, 'rank', sv.rank, 'requires_plan', sv.requires_plan)) from public.score_verdicts sv))
  );
  return v_res;
end;
$function$;
comment on function private.scorecard_compute_with(uuid, jsonb) is '093: nota e veredito de uma avaliação com o modelo recebido (o em uso ou o proposto). Interna, fora da API.';
revoke all on function private.scorecard_compute_with(uuid, jsonb) from public, anon, authenticated;

-- A nota de verdade: mesmo nome, mesma resposta e mesmas permissões de antes.
create or replace function public.scorecard_compute(p_assessment uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.scorecard_compute_with(p_assessment, private.scorecard_model_config());
$$;

-- Simulação: uma linha por fornecedor com decisão vigente, no escopo de quem lê. Não grava nada.
create or replace function public.simulate_scorecard_proposal(p_id uuid)
returns table (vendor_id uuid, vendor_name text, assessment_id uuid,
               score_now numeric, score_new numeric, verdict_now text, verdict_new text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_new jsonb;
  v_now jsonb := private.scorecard_model_config();
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver a simulação do modelo';
  end if;
  select p.config into v_new from public.scorecard_model_proposals p where p.id = p_id and p.status = 'pendente';
  if v_new is null then
    raise exception 'A simulação só existe para proposta que espera o comitê';
  end if;
  return query
    select x.vendor_id, x.name, x.assessment_id,
           (x.n ->> 'final_score_exact')::numeric, (x.p ->> 'final_score_exact')::numeric,
           x.n ->> 'computed_verdict', x.p ->> 'computed_verdict'
      from (select d.vendor_id, d.name, d.assessment_id,
                   private.scorecard_compute_with(d.assessment_id, v_now) n,
                   private.scorecard_compute_with(d.assessment_id, v_new) p
              from (select distinct on (vd.vendor_id) vd.vendor_id, v.name, vd.assessment_id
                      from public.vendor_decisions vd
                      join public.vendors v on v.id = vd.vendor_id
                     where vd.status = 'vigente' and public.can_see_vendor(vd.vendor_id)
                     order by vd.vendor_id, vd.decided_at desc) d) x
     order by (x.n ->> 'computed_verdict') is not distinct from (x.p ->> 'computed_verdict'),
              abs(coalesce((x.p ->> 'final_score_exact')::numeric, 0) - coalesce((x.n ->> 'final_score_exact')::numeric, 0)) desc,
              x.name;
end;
$$;
comment on function public.simulate_scorecard_proposal(uuid) is 'UX-17h4 (093): nota e veredito de hoje e com a proposta pendente, por fornecedor com decisão vigente. Só leitura; decisões gravadas não mudam.';
revoke all on function public.simulate_scorecard_proposal(uuid) from public, anon;
grant execute on function public.simulate_scorecard_proposal(uuid) to authenticated;
