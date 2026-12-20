-- =====================================================================
-- TPRM Platform - Migração 050: escopo por área nas funções security definer
--
--   Etapa 1b, fatia C0.2 do ROADMAP (achado U8 = revisão independente A6).
--
--   Problema: a 040 e a 042 restringiram o dono de risco às áreas dele nas
--   TABELAS (vendors, assessments, vendor_risks...). Mas quatro funções
--   security definer, que leem as tabelas sem passar pelo RLS, só conferiam
--   is_member(). Um dono de risco de outra área (ou sem área) conseguia ler,
--   pela API, a nota, os controles obrigatórios e a cobertura do questionário
--   de um fornecedor que não vê na tela, se soubesse o id da avaliação
--   (uuid aleatório: baixa probabilidade, mas é falha de controle de acesso,
--   ISO 27001 A.5.15 e A.8.3; LGPD art. 46).
--
--   Correção: o mesmo escopo da 040, da 046 e da 049.
--     * vendor_scorecard(avaliação): devolve null quando o fornecedor está
--       fora do escopo (igual a "não encontrado": não revela que existe).
--     * mandatory_status(avaliação): sem linhas fora do escopo.
--     * mandatory_gaps(): lista só fornecedores do escopo.
--     * questionnaire_coverage(questionário): questionário genérico (sem
--       fornecedor) segue para qualquer membro; o de um fornecedor só para
--       quem vê o fornecedor.
--     * Políticas de questionnaires e questionnaire_items: mesma regra, para
--       a leitura direta pela API.
--
--   can_see_vendor() já inclui is_member() e devolve true para quem não é
--   dono de risco (analista, CISO, comitê, admin), então a equipe não muda.
--   Assinaturas iguais: create or replace mantém os grants; os grants vão
--   repetidos no fim por clareza (mínimo privilégio: nada para anon).
--
--   Teste: supabase/tests/regressao/r10 e r11 (rodam no CI, PR 112).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 049.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Scorecard ---------------------------------------------------------------------------------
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

-- 2. Controles obrigatórios da avaliação -------------------------------------------------------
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
     and public.can_see_vendor(a.vendor_id)  -- 050
   order by it.position;
$$;

-- 3. Lacunas de controles obrigatórios (Biblioteca) --------------------------------------------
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
     and public.can_see_vendor(v.id)  -- 050
     and d.status = 'vigente'
     and m.status = 'aprovado'
     and public.mandatory_applies(m, v.tier, v.solution_type, v.t_data_type, v.integration_effective)
     and not exists (select 1 from public.questionnaire_items it
                      where it.questionnaire_id = a.questionnaire_id and it.control_id = m.control_id
                        and it.mandatory_effect is not null)
   order by v.is_critical desc, v.name, c.code;
$$;

-- 4. Cobertura do questionário -----------------------------------------------------------------
create or replace function public.questionnaire_coverage(p_questionnaire uuid)
returns table (framework_id uuid, code text, name text, total int, covered int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.questionnaires q,
    lateral public.coverage_of(
      q.framework_ids,
      coalesce((select array_agg(distinct x) from public.questionnaire_items i, unnest(i.requirement_ids) x
                where i.questionnaire_id = q.id), '{}')) c
  where q.id = p_questionnaire
    and public.is_member()
    and (q.vendor_id is null or public.can_see_vendor(q.vendor_id));  -- 050
$$;

-- 5. Leitura direta das tabelas de questionário ------------------------------------------------
drop policy if exists questionnaires_select on public.questionnaires;
create policy questionnaires_select on public.questionnaires
  for select to authenticated
  using ((select public.is_member()) and (vendor_id is null or public.can_see_vendor(vendor_id)));

drop policy if exists q_items_select on public.questionnaire_items;
create policy q_items_select on public.questionnaire_items
  for select to authenticated
  using (exists (select 1 from public.questionnaires q where q.id = questionnaire_id));  -- RLS de questionnaires

revoke all on function public.vendor_scorecard(uuid) from public, anon;
revoke all on function public.mandatory_status(uuid) from public, anon;
revoke all on function public.mandatory_gaps() from public, anon;
revoke all on function public.questionnaire_coverage(uuid) from public, anon;
grant execute on function public.vendor_scorecard(uuid) to authenticated;
grant execute on function public.mandatory_status(uuid) to authenticated;
grant execute on function public.mandatory_gaps() to authenticated;
grant execute on function public.questionnaire_coverage(uuid) to authenticated;

commit;
