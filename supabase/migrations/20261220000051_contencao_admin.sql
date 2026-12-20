-- =====================================================================
-- TPRM Platform - Migração 051: o admin não muda as regras da nota nem decide fornecedor
--
--   Etapa 1b, fatia C0.3 do ROADMAP (achados U5 e U13 = revisão independente
--   A3 e M3, mais o ajuste 2.1 da auditoria do plano, caso K01).
--
--   Problema (segregação de funções, ISO 27001 A.5.3; trilha existe, mas não
--   impede): o admin, sozinho e pela API, podia
--     * mudar faixas de veredito e de conceito, pesos de domínio e bloqueios
--       (score_*), o mínimo de evidência e o SLA dos achados (org_settings);
--     * desativar um controle da biblioteca ou baixar o peso dele (controls).
--       No K01, desativar o TP-INC-02 (bloqueio) tirava o bloqueio de todo
--       questionário novo, porque preview_questionnaire filtra c.active;
--     * decidir o veredito do fornecedor (decide_vendor aceitava is_staff()).
--   Quem administra o sistema não deve definir nem aplicar a régua de risco.
--
--   Correção (contenção até a D1 trazer o modelo versionado com aprovação):
--     1. score_domains, score_grades, score_verdicts, score_blockers: sem
--        UPDATE nem INSERT para authenticated; saem as políticas de escrita
--        do admin. Leitura igual. Mudança do modelo, até a D1, só por
--        migração revisada em PR (fica no git e na trilha do banco).
--     2. org_settings: sai o UPDATE de evidence_min_pct e dos quatro SLA.
--        Setor e motivo seguem com o admin (regulação, não nota).
--     3. controls: controle da biblioteca não muda peso nem "ativo". Controle
--        próprio (customizado) segue editável, menos peso e "ativo" quando
--        ele é bloqueio (score_blockers) ou obrigatório (proposto ou aprovado).
--     4. decide_vendor: só o analista. Corpo igual ao da 033; muda só a
--        checagem de papel, com coalesce (regra da 044).
--
--   Teste: supabase/tests/regressao/r12_c03_contencao_admin.sql (D06, K01, D03).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 050.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Tabelas do modelo da nota -----------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['score_domains', 'score_grades', 'score_verdicts', 'score_blockers'] loop
    execute format('drop policy if exists %1$s_update_admin on public.%1$s', t);
    execute format('revoke insert, update, delete on public.%s from anon, authenticated', t);
  end loop;
end;
$$;
drop policy if exists score_blockers_insert_admin on public.score_blockers;
revoke insert (id, reason, tier_max, only_sensitive) on public.score_blockers from authenticated;
revoke update (weight, dimension) on public.score_domains from authenticated;
revoke update (min_score) on public.score_grades from authenticated;
revoke update (label, min_score, requires_plan) on public.score_verdicts from authenticated;
revoke update (reason, tier_max, only_sensitive, active) on public.score_blockers from authenticated;

-- 2. Mínimo de evidência e SLA -----------------------------------------------------------------
revoke update (evidence_min_pct, sla_critico, sla_alto, sla_medio, sla_baixo) on public.org_settings from authenticated;

-- 3. Peso e "ativo" dos controles --------------------------------------------------------------
create or replace function public.controls_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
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
$$;

-- 4. Decisão do fornecedor: só o analista ------------------------------------------------------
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

commit;
