-- =====================================================================
-- TPRM Platform - Migração 054: questionário amarrado ao tier e bloqueios sempre incluídos
--
--   Etapa 1b, fatia C1.3 do ROADMAP (achado U2 = revisão independente C2,
--   crítico; melhoria 3.4 da auditoria). Regra da nota I3-v2.3.
--
--   Problema: tier e frameworks eram livres no formulário do questionário.
--     * Questionário só com ISO 27001 para Tier 1 ficava sem o TP-INC-02
--       (aviso de incidente), que é bloqueio (S03); só CIS ficava sem os 3
--       bloqueios (S08). Sem a pergunta, o bloqueio nunca disparava.
--     * Dava para mandar questionário de Tier 3 (só o essencial) para
--       fornecedor Tier 1 (S07), inclusive por questionário genérico, porque
--       assessments_guard só conferia o fornecedor quando havia um.
--
--   Correção (prática de mercado: eliminatório sempre presente e
--   profundidade pelo risco inerente; NIST CSF 2.0 GV.SC-06; ISO 27001 A.5.20):
--     1. create_questionnaire: com fornecedor, tier menos exigente que o do
--        fornecedor é recusado; bloqueio aplicável entra sempre, mesmo fora
--        dos frameworks; obrigatórios usam o tier do fornecedor.
--     2. assessments_guard: ao criar a avaliação (ou trocar o questionário),
--        questionário de tier menos exigente que o do fornecedor é recusado,
--        com ou sem fornecedor no questionário.
--     3. scorecard_compute: bloqueio aplicável ausente do questionário entra
--        na lista como "não avaliado" (missing) e o veredito fica vetado.
--
--   Transição: questionários e avaliações antigos não mudam (questionário é
--   foto congelada). Avaliação antiga sem um bloqueio aplicável passa a
--   aparecer vetada no cálculo ao vivo; a decisão já tomada não muda. O
--   relatório das decisões vigentes afetadas vem na C1.5.
--
--   Teste: supabase/tests/regressao/r22_c13_questionario_tier.sql (S03, S07, S08 e positivos).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 053.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

create or replace function public.scorecard_rule_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'I3-v2.3'::text $$;

-- 1. Montagem do questionário (corpo da 031, mais tier do fornecedor e bloqueios) -----------------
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
  v_vt   smallint;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode montar questionário';
  end if;
  if p_frameworks is null or cardinality(p_frameworks) = 0 then
    raise exception 'Escolha pelo menos um framework';
  end if;
  select t_data_type, integration_effective, tier into v_data, v_int, v_vt from public.vendors where id = p_vendor;
  -- 054 (C1.3): questionário de fornecedor segue o tier dele; tier menos exigente é recusado.
  if p_vendor is not null and v_vt is not null and p_tier is not null and p_tier > v_vt then
    raise exception 'O fornecedor é Tier %: o questionário precisa ser do Tier % (ou mais exigente). Questionário de Tier % deixaria controles de fora', v_vt, v_vt, p_tier;
  end if;

  insert into public.questionnaires (name, vendor_id, tier, solution_type, framework_ids, profile_id, is_demo, created_by)
  values (p_name, p_vendor, p_tier, p_solution, p_frameworks, p_profile,
          coalesce((select is_demo from public.vendors where id = p_vendor), false), auth.uid())
  returning id into v_id;

  with mand as (
    select m.control_id, m.effect from public.mandatory_controls m
     where m.status = 'aprovado' and public.mandatory_applies(m, coalesce(v_vt, p_tier), p_solution, v_data, v_int)  -- 054: tier do fornecedor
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
  ), blk as (
    -- 054 (C1.3): bloqueio aplicável entra sempre, mesmo fora dos frameworks escolhidos.
    -- Sem fornecedor (questionário genérico), entra o de dado sensível também, por precaução.
    select c.id, c.code, c.domain, c.title, c.question, c.evidence_hint, c.weight, c.depth,
           coalesce(array_agg(f.code || ' ' || r.ref order by f.code, r.ref) filter (where f.id is not null), '{}'),
           coalesce(array_agg(r.id order by f.code, r.ref) filter (where f.id is not null), '{}'),
           100000::bigint, 0
      from public.controls c
      join public.score_blockers b on b.id = c.code and b.active
      left join public.control_mappings cm on cm.control_id = c.id
      left join public.framework_requirements r on r.id = cm.requirement_id
      left join public.frameworks f on f.id = r.framework_id and f.active
     where c.active
       and (b.tier_max is null or coalesce(v_vt, p_tier, 1) <= b.tier_max)
       and (not b.only_sensitive or p_vendor is null or v_data = 'sensivel')
       and not exists (select 1 from regular g where g.control_id = c.id)
       and not exists (select 1 from mand where mand.control_id = c.id)
     group by c.id
  ), allq as (
    select * from regular union all select * from extra union all select * from blk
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

revoke all on function public.create_questionnaire(text, uuid[], int, text, uuid, uuid) from public, anon;
grant execute on function public.create_questionnaire(text, uuid[], int, text, uuid, uuid) to authenticated;

-- 2. Avaliação: questionário do tier do fornecedor (corpo da 006, mais a trava) -------------------
create or replace function public.assessments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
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
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.status := 'rascunho';
    new.token_hash := null;
    new.token_expires_at := null;
    new.created_by := auth.uid();
    if new.due_date < current_date + 3 then
      raise exception 'Prazo mínimo de 3 dias para o fornecedor responder';
    end if;
  end if;
  return new;
end;
$$;

-- 3. Nota: bloqueio ausente do questionário = não avaliado (corpo da 053) --------------------------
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
begin
  select * into v_a from public.assessments where id = p_assessment;
  if not found then
    return null;
  end if;
  select * into v_v from public.vendors where id = v_a.vendor_id;
  select * into v_q from public.questionnaires where id = v_a.questionnaire_id;
  select coalesce(evidence_min_pct, 60) into v_min_pct from public.org_settings where id;

  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'title', i.title, 'domain', i.domain,
           'weight', i.weight, 'requirement_ids', to_jsonb(i.requirement_ids), 'answer', a.answer, 'review', r.verdict,
           'score', case when a.answer = 'na' and r.verdict = 'na_recusado' then 0  -- 053: N/A recusado vale Não
                         when a.answer is null or a.answer = 'na' then null
                         when r.verdict = 'contradiz' then 0
                         when a.answer = 'sim' then 100
                         when a.answer = 'parcial' then 50
                         else 0 end)), '[]')
    into v_items
  from public.questionnaire_items i
  left join public.assessment_answers a on a.assessment_id = p_assessment and a.position = i.position
  left join public.answer_reviews r on r.assessment_id = p_assessment and r.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id;

  select coalesce(jsonb_agg(jsonb_build_object('domain', x.domain, 'dimension', x.dimension, 'weight', x.weight,
           'score', x.score, 'scored', x.scored, 'total', x.total)), '[]')
    into v_domains
  from (select it.domain, coalesce(d.dimension, 'seguranca') dimension, coalesce(d.weight, 0) weight,
               sum(it.score * it.weight)::numeric / nullif(sum(it.weight) filter (where it.score is not null), 0) score,
               count(it.score)::int scored, count(*)::int total
        from jsonb_to_recordset(v_items) it(domain text, weight int, score int)
        left join public.score_domains d on d.id = it.domain
        group by it.domain, d.dimension, d.weight) x;

  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_final from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0;
  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_sec from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'seguranca';
  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_priv from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'privacidade';

  select id into v_grade from public.score_grades where min_score <= coalesce(v_final, 0) order by min_score desc limit 1;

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

  if jsonb_array_length(v_blockers) > 0 or v_final is null then
    v_verdict := 'vetado';
  else
    select id into v_verdict from public.score_verdicts where min_score <= v_final order by min_score desc limit 1;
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
    'security_score', v_sec,
    'privacy_score', v_priv,
    'grade', v_grade,
    'computed_verdict', v_verdict,
    'blockers', v_blockers,
    'evidence', v_ev || jsonb_build_object('pct', v_pct, 'min_pct', v_min_pct),
    'confidence', case when v_pct is null then null when v_pct >= v_min_pct then 'alta' else 'baixa' end,
    'domains', (select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'dimension', dimension, 'weight', weight,
                  'score', round(score)::int, 'scored', scored, 'total', total) order by weight desc, domain), '[]') from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int)),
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
      'domains', (select jsonb_object_agg(id, jsonb_build_object('weight', weight, 'dimension', dimension)) from public.score_domains),
      'grades', (select jsonb_object_agg(id, min_score) from public.score_grades),
      'verdicts', (select jsonb_object_agg(id, jsonb_build_object('min', min_score, 'label', label, 'rank', rank, 'requires_plan', requires_plan)) from public.score_verdicts))
  );
  return v_res;
end;
$$;

revoke all on function public.scorecard_compute(uuid) from public, anon, authenticated;

commit;
