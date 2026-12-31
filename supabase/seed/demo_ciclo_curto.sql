-- =====================================================================
-- TPRM Platform - DEMO: ciclo curto para fornecedores ativos sem decisão.
-- 100% FICTÍCIO. Decisão do Tanilo em 21/12/2026.
--
-- Por quê: desde a migração 059 (C2.2), "Ativo" e "Em contratação" exigem
-- decisão vigente, não vetada e dentro da validade. As cargas antigas
-- puseram esses status direto. Esta carga dá a cada um um ciclo curto
-- REAL, pelas mesmas funções da tela e com o papel de cada pessoa:
--   1. analista monta o questionário (ISO 27001 + LGPD, tier do fornecedor)
--      e envia o convite;
--   2. respostas do fornecedor (caminho confiável do SQL Editor, como na
--      carga da Épsilon: o contato fictício não faz login) com um PDF
--      sintético em cada Sim e Parcial; a conferência do envio é a mesma
--      da tela (assessment_submit_check);
--   3. analista dá o parecer de cada resposta e conclui (achados nascem
--      pela regra v2 da migração 060);
--   4. plano de ação para os achados e decisão do analista pelo veredito
--      calculado; Tier 1, crítico e risco acima do limite passam pela
--      assinatura do CISO ou do comitê (099).
-- Perfis: em um de cada três fornecedores, duas respostas Parcial e uma
-- Não (fora de bloqueio e obrigatório); a pergunta de entrada da
-- transferência internacional (061) alterna entre "Não" e "Sim" com países.
--
-- ANTES: suba no bucket "evidencias" a pasta "q" gerada por
--   python3 scripts/demo/gerar-evidencias-ciclo-curto.py
-- (arraste a pasta inteira para a raiz do bucket; os caminhos e os ids são
-- fixos, calculados do nome do fornecedor). Se faltar arquivo, a carga
-- para e diz quantos e de qual fornecedor.
-- Também reavalia fornecedor da demo cuja decisão vigente teria outro veredito pela regra de hoje
-- (decisions_rule_drift, 057): o analista registra "reavaliar" e a nova decisão substitui a antiga.
-- Pré-requisitos: demo_seed, demo_roles e demo_areas (e as migrações até a 062).
-- Rodar de novo só pega quem ainda está sem decisão válida.
-- Nada secreto neste arquivo; só e-mails @example.com.
-- =====================================================================

create or replace function pg_temp.act_as(p_role text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('role', 'postgres', true);
  if p_role = 'postgres' then
    perform set_config('request.jwt.claims', '', true);
    return null;
  end if;
  select p.user_id into v from public.profiles p join auth.users u on u.id = p.user_id
   where p.role = p_role and p.is_active
   order by (u.email ilike '%@example.com') desc, u.created_at limit 1;
  if v is null then raise exception 'Sem usuário com papel %', p_role; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  return v;
end $$;

do $$
declare
  -- Mesmo PDF sintético em todos os caminhos (gerado pelo script; conteúdo fixo).
  c_sha  constant text := '587c051e7537be486ee49c8821826ce5f4155b03848563f6f87375f55c37527f';
  c_size constant int  := 924;
  v_analyst uuid; vv record; it record; v_a uuid; v_q uuid; v_k int := 0;
  v_missing int; v_med boolean; v_parcial int; v_nao int; v_ans text; v_gate text;
  v_verdict text; v_dec uuid; v_status text; v_exc boolean; v_f record; v_done int := 0; v_list text := '';
begin
  if exists (select 1 from public.vendors v where v.is_demo and v.status in ('ativo', 'em_contratacao')
              and not public.vendor_has_valid_decision(v.id)
              and exists (select 1 from public.assessments a where a.id = md5('tprm-demo-ciclo-curto:' || v.name)::uuid)) then
    raise exception 'Há fornecedor com o ciclo curto já começado e sem decisão: confira antes de rodar de novo.';
  end if;

  -- Decisão vigente cujo veredito calculado hoje seria outro (057, ex.: Eta Telecom na homologação,
  -- questionário antigo sem a TP-PRI-03): o analista registra "reavaliar" e o fornecedor entra no ciclo.
  perform pg_temp.act_as('analyst');
  create temp table t_drift on commit drop as
    select d.decision_id, d.vendor_id, d.computed_then, d.computed_now from public.decisions_rule_drift() d
     join public.vendors x on x.id = d.vendor_id
    where x.is_demo and d.verdict_changes and d.reviewed_outcome is null;
  for v_f in select * from t_drift loop
    perform public.review_decision_rule(v_f.decision_id, 'reavaliar',
      format('Regra vigente calcula %s (a decisão calculou %s): reavaliação pelo ciclo curto da demo.', v_f.computed_now, v_f.computed_then));
  end loop;
  perform pg_temp.act_as('postgres');

  for vv in select vd.* from public.vendors vd
            where vd.is_demo and vd.status in ('ativo', 'em_contratacao')
              and (not public.vendor_has_valid_decision(vd.id) or vd.id in (select vendor_id from t_drift))
            order by vd.name loop
    v_k := v_k + 1;
    v_a := md5('tprm-demo-ciclo-curto:' || vv.name)::uuid;
    v_med := v_k % 3 = 0;

    -- 1. questionário do tier do fornecedor e convite
    v_analyst := pg_temp.act_as('analyst');
    v_q := public.create_questionnaire('Reavaliação ' || vv.name,
             array(select id from public.frameworks where code in ('ISO27001', 'LGPD')),
             coalesce(vv.tier, 1), vv.solution_type, vv.id, null);
    perform pg_temp.act_as('postgres');
    insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, created_by)
    values (v_a, v_q, vv.id, 'Contato ' || split_part(vv.name, ' ', 1) || ' (fictício)', vv.contact_email, current_date + 15, v_analyst);
    perform pg_temp.act_as('analyst');
    perform public.send_assessment(v_a);

    -- 2. respostas e arquivos
    perform pg_temp.act_as('postgres');
    v_parcial := 0; v_nao := 0;
    for it in select i.position, i.code, i.gate_question, i.detail_label,
                     (i.mandatory_effect is not null or i.code in (select id from public.score_blockers where active)) as critical
                from public.questionnaire_items i where i.questionnaire_id = v_q order by i.position loop
      v_gate := null;
      if it.gate_question is not null then
        v_gate := case when v_k % 2 = 0 then 'nao' else 'sim' end;
      end if;
      if v_gate = 'nao' then
        v_ans := 'na';
      elsif v_med and not it.critical and v_parcial < 4 then
        v_ans := 'parcial'; v_parcial := v_parcial + 1;
      elsif v_med and not it.critical and v_nao < 4 then
        v_ans := 'nao'; v_nao := v_nao + 1;
      else
        v_ans := 'sim';
      end if;
      insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note, na_justification, gate_answer, detail)
      values (v_a, it.position, v_ans,
              case v_ans when 'nao' then 'Controle ainda não implantado; previsto no plano de ação (resposta sintética).'
                         when 'parcial' then 'Implantado em parte dos ambientes (resposta sintética).' end,
              case when v_ans in ('sim', 'parcial') then 'Evidência sintética de ' || it.code || '.' end,
              case when v_ans = 'na' then 'Pergunta de entrada respondida "Não": ' || it.gate_question end,
              v_gate,
              case when v_ans in ('sim', 'parcial') and it.detail_label is not null
                   then 'Brasil (São Paulo) para produção e backup; suporte no Brasil e em Portugal (dado sintético).' end);
      if v_ans in ('sim', 'parcial') then
        insert into public.answer_evidence_files (assessment_id, position, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
        select v_a, it.position, vv.id, o.name, lower(it.code) || '-evidencia-sintetica.pdf', 'application/pdf', c_size, c_sha, v_analyst
          from storage.objects o
         where o.bucket_id = 'evidencias'
           and o.name = format('q/%s/%s/%s.pdf', v_a, it.position, md5('tprm-demo-evid:' || v_a || ':' || it.position)::uuid);
      end if;
    end loop;
    select count(*) into v_missing from public.assessment_answers x
     where x.assessment_id = v_a and x.answer in ('sim', 'parcial')
       and not exists (select 1 from public.answer_evidence_files f where f.assessment_id = v_a and f.position = x.position);
    if v_missing > 0 then
      raise exception 'Faltam % arquivo(s) de evidência de "%" no Storage (pasta q/%/). Suba a pasta gerada pelo script antes.', v_missing, vv.name, v_a;
    end if;
    perform public.assessment_submit_check(v_a);
    update public.assessments set status = 'respondido', submitted_at = now(), last_activity_at = now() where id = v_a;

    -- 3. parecer do analista e conclusão
    perform pg_temp.act_as('analyst');
    perform public.review_assessment(v_a, 'iniciar');
    for it in select x.position, x.answer from public.assessment_answers x where x.assessment_id = v_a and x.answer in ('sim', 'parcial', 'na') order by x.position loop
      if it.answer = 'na' then
        perform public.review_answer(v_a, it.position, 'na_aceito', 'Contrato e cadastro confirmam operação só no Brasil, sem transferência internacional.');
      else
        perform public.review_answer(v_a, it.position, 'comprova', 'Documento sintético confere com a resposta.');
      end if;
    end loop;
    perform public.review_assessment(v_a, 'concluir');

    -- 4. plano de ação para os achados e decisão pelo veredito calculado
    for v_f in select id, title, due_date from public.findings
                where assessment_id = v_a and status not in ('encerrado', 'descartado') loop
      insert into public.remediation_actions (finding_id, title, owner_party, due_date)
      values (v_f.id, 'Corrigir: ' || regexp_replace(v_f.title, '^[A-Z-]+[0-9]+ · ', ''), 'fornecedor', least(v_f.due_date, current_date + 60));
    end loop;
    v_verdict := public.vendor_scorecard(v_a) ->> 'computed_verdict';
    if v_verdict not in ('aprovado', 'condicional_b', 'condicional_a') then
      raise exception 'Ciclo curto de "%" deu "%" (%): ajuste o perfil de respostas da carga.', vv.name, v_verdict, public.vendor_scorecard(v_a) -> 'inconclusive_reasons';
    end if;
    -- 106 (item 35): o papel no tratamento vem antes da decisão, só para quem recebe dado pessoal
    if exists (select 1 from public.vendors x where x.id = (select y.vendor_id from public.assessments y where y.id = v_a)
                and x.privacy_role is null and x.t_data_type in ('pessoal', 'sensivel')) then
      perform public.set_vendor_privacy_role((select y.vendor_id from public.assessments y where y.id = v_a), 'operador', null, 'Classificação inicial da demo (dado fictício)');
    end if;
    v_dec := public.decide_vendor(v_a, v_verdict,
      'Reavaliação pelo ciclo curto da demo: veredito calculado pela régua vigente (carga sintética).');
    -- 099 (R2): Tier 1 e crítico pedem assinatura; risco acima do limite vira exceção de 6 meses.
    select d.status, d.is_exception into v_status, v_exc from public.vendor_decisions d where d.id = v_dec;
    if v_status = 'pendente' then
      perform pg_temp.act_as(case when vv.is_critical then 'committee' else 'ciso' end);
      perform public.approve_vendor_decision(v_dec, true,
        case when v_exc then 'Exceção por 6 meses, com o risco acima do limite em acompanhamento mensal (carga sintética).'
             else 'Avaliação e plano de ação conferidos (carga sintética).' end,
        case when v_exc then current_date + 180 end);
    end if;
    v_done := v_done + 1;
    v_list := v_list || format('%s%s: %s', case when v_done > 1 then '; ' end, vv.name, v_verdict);
  end loop;
  perform pg_temp.act_as('postgres');
  raise notice 'Ciclo curto aplicado em % fornecedor(es): %', v_done, v_list;
end $$;
