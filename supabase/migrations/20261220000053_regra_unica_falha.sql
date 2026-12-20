-- =====================================================================
-- TPRM Platform - Migração 053: regra única de falha de controle e parecer obrigatório
--
--   Etapa 1b, fatia C1.2 do ROADMAP (achados U1 e U3 = revisão independente
--   C1 e A1; ajuste 2.2 e melhoria 3.5 da auditoria). Regra da nota I3-v2.2.
--
--   Problema:
--     * Bloqueio só disparava com "Não" ou "contradiz". "Parcial", evidência
--       "insuficiente" e N/A passavam, e N/A nem era revisado (só Sim e
--       Parcial tinham parecer). Um fornecedor Tier 1 respondia N/A no aviso
--       de incidente (TP-INC-02) e era aprovado (caso S12).
--     * Controles obrigatórios usavam outra regra (Parcial e N/A = não atende;
--       Tier 3 atendia sem parecer, olhando o tier do questionário).
--     * Dava para concluir a avaliação sem nenhum parecer (D01).
--
--   Correção (prática de mercado: eliminatório sempre presente, N/A validado,
--   evidência validada em Tier 1; NIST CSF 2.0 GV.SC-06/07; ISO 27001 A.5.19-A.5.21):
--     1. control_fails(resposta, parecer): falha com Não, Parcial, parecer
--        insuficiente, contradiz ou N/A recusado. Uma regra para bloqueio e
--        obrigatório (achados usam a mesma função na C2.3).
--     2. Parecer de N/A: review_answer aceita N/A com "na_aceito" ou
--        "na_recusado" (recusado exige motivo). N/A recusado vale Não na nota.
--     3. Bloqueio ou obrigatório aplicável NÃO aceita N/A: o banco recusa
--        gravar (gatilho em assessment_answers, vale para portal, login do
--        fornecedor e API) e o portal tira a opção (na_allowed). Exceção
--        legítima vai pela exceção ao veredito (CISO ou comitê).
--     4. Parecer obrigatório para concluir: todo controle de bloqueio ou
--        obrigatório respondido Sim/Parcial, em qualquer tier, e, no Tier 1 e
--        2 (tier do fornecedor), toda resposta Sim, Parcial ou N/A.
--     5. Confiança baixa (comprova abaixo do mínimo) limita o veredito a
--        condicional B. Punição dupla intencional com o desconto da C1.4.
--     6. mandatory_status usa control_fails; "Tier 3 por declaração" passa a
--        olhar o tier do fornecedor e exige parecer (comprova ou só declara).
--
--   Transição: avaliações antigas com N/A ou Parcial em bloqueio passam a
--   aparecer vetadas no cálculo ao vivo; a decisão já tomada não muda (foto
--   congelada). O relatório das decisões vigentes afetadas vem na C1.5.
--
--   Teste: supabase/tests/regressao/r21_c12_regra_unica_bloqueio.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 052.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

create or replace function public.scorecard_rule_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'I3-v2.2'::text $$;

-- 1. Regra única --------------------------------------------------------------------------------
create or replace function public.control_fails(p_answer text, p_review text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_answer in ('nao', 'parcial') or p_review in ('insuficiente', 'contradiz', 'na_recusado'), false);
$$;
grant execute on function public.control_fails(text, text) to authenticated;

-- Item é bloqueio aplicável a este fornecedor ou controle obrigatório da empresa?
-- Interna (sem execute para authenticated): quem chama já conferiu acesso.
create or replace function public.item_accepts_na(p_assessment uuid, p_position int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
      from public.assessments a
      join public.vendors v on v.id = a.vendor_id
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = p_position
     where a.id = p_assessment
       and (it.mandatory_effect is not null
            or exists (select 1 from public.score_blockers b
                        where b.id = it.code and b.active
                          and (b.tier_max is null or coalesce(v.tier, 1) <= b.tier_max)
                          and (not b.only_sensitive or v.t_data_type = 'sensivel'))));
$$;
revoke all on function public.item_accepts_na(uuid, int) from public, anon, authenticated;

-- 2. Parecer de N/A ------------------------------------------------------------------------------
alter table public.answer_reviews drop constraint answer_reviews_verdict_check;
alter table public.answer_reviews add constraint answer_reviews_verdict_check
  check (verdict in ('comprova', 'so_declara', 'insuficiente', 'contradiz', 'na_aceito', 'na_recusado'));

create or replace function public.review_answer(p_assessment uuid, p_position int, p_verdict text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_answer text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if not exists (select 1 from public.assessments where id = p_assessment and status = 'em_revisao') then
    raise exception 'Esta avaliação não está em revisão';
  end if;
  select answer into v_answer from public.assessment_answers where assessment_id = p_assessment and position = p_position;
  if v_answer in ('sim', 'parcial') then
    if p_verdict not in ('comprova', 'so_declara', 'insuficiente', 'contradiz') then
      raise exception 'Parecer da evidência inválido';
    end if;
  elsif v_answer = 'na' then
    if p_verdict not in ('na_aceito', 'na_recusado') then
      raise exception 'N/A recebe parecer "N/A aceito" ou "N/A recusado"';
    end if;
  else
    raise exception 'Só respostas Sim, Parcial ou N/A recebem parecer';
  end if;
  if p_verdict in ('insuficiente', 'contradiz', 'na_recusado') and char_length(coalesce(v_note, '')) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres) para evidência insuficiente, que contradiz ou N/A recusado';
  end if;
  insert into public.answer_reviews (assessment_id, position, verdict, note, reviewed_by, reviewed_at)
  values (p_assessment, p_position, p_verdict, left(v_note, 1000), auth.uid(), now())
  on conflict (assessment_id, position) do update
    set verdict = excluded.verdict, note = excluded.note, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at;
end;
$$;
revoke all on function public.review_answer(uuid, int, text, text) from public, anon;
grant execute on function public.review_answer(uuid, int, text, text) to authenticated;

-- 3. Bloqueio e obrigatório não aceitam N/A ------------------------------------------------------
create or replace function public.assessment_answers_na_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.answer = 'na' and (tg_op = 'INSERT' or old.answer is distinct from 'na')
     and not public.item_accepts_na(new.assessment_id, new.position) then
    raise exception 'Este controle é de bloqueio ou obrigatório da empresa e não aceita N/A. Responda Sim, Parcial ou Não; uma exceção passa pelo CISO ou pelo comitê';
  end if;
  return new;
end;
$$;
revoke all on function public.assessment_answers_na_guard() from public, anon, authenticated;
drop trigger if exists assessment_answers_na_guard on public.assessment_answers;
create trigger assessment_answers_na_guard
  before insert or update of answer on public.assessment_answers
  for each row execute function public.assessment_answers_na_guard();

-- 4. Parecer obrigatório para concluir -----------------------------------------------------------
-- Interna: conta respostas que ainda pedem parecer.
create or replace function public.assessment_pending_reviews(p_assessment uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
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
     );
$$;
revoke all on function public.assessment_pending_reviews(uuid) from public, anon, authenticated;

create or replace function public.review_assessment(p_assessment uuid, p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_v public.vendors%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if p_step = 'iniciar' then
    update public.assessments set status = 'em_revisao', token_hash = null, token_expires_at = null
     where id = p_assessment and status = 'respondido';
  elsif p_step = 'concluir' then
    select v.* into v_v from public.vendors v join public.assessments a on a.vendor_id = v.id
     where a.id = p_assessment;
    if v_v.integration_effective = 'nao_sei'
       and not exists (select 1 from public.assessments a where a.id = p_assessment
                          and a.integration_open_reason is not null) then
      raise exception 'Integração entre sistemas ainda em aberto: informe o motivo para concluir mesmo assim';
    end if;
    -- 053: parecer obrigatório antes de concluir.
    if public.assessment_pending_reviews(p_assessment) > 0 then
      raise exception 'Faltam % parecer(es) de evidência: todo controle de bloqueio ou obrigatório (em qualquer tier) e, no Tier 1 e 2, toda resposta Sim, Parcial ou N/A precisam de parecer antes de concluir',
        public.assessment_pending_reviews(p_assessment);
    end if;
    update public.assessments set status = 'concluido', closed_at = now()
     where id = p_assessment and status = 'em_revisao';
    if found then
      perform public.generate_findings(p_assessment);
      if v_v.integration_divergent and not exists (
           select 1 from public.findings f where f.assessment_id = p_assessment and f.rule_version = 'INT-v1') then
        insert into public.findings (vendor_id, assessment_id, title, description, severity, origin, rule_version)
        values (v_v.id, p_assessment, 'Integração entre sistemas divergente',
                'Analista respondeu "' || v_v.integration_answer_analyst || '" e o fornecedor "'
                || v_v.integration_answer_vendor || '". Confirmar com o fornecedor e com a área de negócio.',
                'medio', 'regra', 'INT-v1');
      end if;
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

-- 5. Cálculo da nota: regra única nos bloqueios, N/A recusado = Não, confiança limita (corpo da 018) ----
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

-- 6. Controles obrigatórios pela mesma regra (corpo da 050) --------------------------------------
create or replace function public.mandatory_status(p_assessment uuid)
returns table (item_position smallint, code text, title text, effect text, answer text,
               review_verdict text, result text, risk_id uuid, risk_status text)
language sql
stable
security definer
set search_path = ''
as $$
  select it.position, it.code, it.title, it.mandatory_effect, ans.answer, rv.verdict,
         case  -- 053: regra única (control_fails); Tier 3 por declaração usa o tier do FORNECEDOR
           when ans.answer is null then 'pendente'
           when (public.control_fails(ans.answer, rv.verdict) or ans.answer = 'na')
                and it.mandatory_effect = 'exige_aceite' and vr.status = 'aceito' then 'aceito'
           when public.control_fails(ans.answer, rv.verdict) or ans.answer = 'na' then 'nao_atende'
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
$$;

revoke all on function public.mandatory_status(uuid) from public, anon;
grant execute on function public.mandatory_status(uuid) to authenticated;

-- 7. Portal: o item diz se aceita N/A (corpo da 006 e da 031, mais na_allowed) ----------------------
create or replace function public.portal_open(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
begin
  v_a := public.portal_assessment(p_token);
  if v_a.id is null then
    return null; -- same answer for wrong, expired or revoked links
  end if;
  if v_a.first_opened_at is null then
    update public.assessments set first_opened_at = now() where id = v_a.id;
  end if;
  return jsonb_build_object(
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'questionnaire', (select name from public.questionnaires where id = v_a.questionnaire_id),
    'contact_name', v_a.contact_name,
    'due_date', v_a.due_date,
    'status', v_a.status,
    'is_demo', v_a.is_demo,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint,
                 'na_allowed', public.item_accepts_na(v_a.id, i.position)) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id)
  );
end;
$$;

revoke all on function public.portal_open(text) from public;
grant execute on function public.portal_open(text) to anon, authenticated;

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
                                  and i.mandatory_effect is not null),
                 'na_allowed', public.item_accepts_na(v_a.id, i.position)) order by i.position), '[]'::jsonb)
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

revoke all on function public.vendor_assessment_open(uuid) from public, anon;
grant execute on function public.vendor_assessment_open(uuid) to authenticated;

commit;
