-- =====================================================================
-- TPRM Platform - Migração 060: achado para toda falha de controle; bloqueio sempre crítico
--
--   Etapa 1b, fatia C2.3 do ROADMAP (revisão independente M4 = achado U14;
--   auditoria, linha C2.4). Caso S10 e descarte de achado de bloqueio.
--
--   Problemas:
--     S10  generate_findings só olhava "Não" e "Parcial". Sim com evidência
--          insuficiente ou que contradiz, e N/A recusado, geravam 0 achados,
--          embora a nota (053) já os tratasse como falha.
--     -    Achado de bloqueio não era forçado a crítico, e um único analista
--          rebaixava a severidade (crítico 15 dias vira baixo 180) ou outro
--          analista descartava o achado com 10 caracteres.
--
--   Correção (regra única de falha da 053, control_fails):
--     1. Na conclusão, achado para toda resposta que falha: Não, Parcial,
--        Sim ou Parcial com parecer insuficiente ou contradiz, N/A recusado, e
--        N/A em bloqueio aplicável (dado antigo). Regra de achado v2.
--     2. Achado de bloqueio aplicável nasce crítico e fica marcado
--        (findings.is_blocker, gravado só pelo banco).
--     3. Pela API, o analista não rebaixa severidade mais de um nível, não
--        rebaixa achado de bloqueio e não descarta achado de bloqueio. Isso só
--        CISO ou comitê, com MFA e justificativa (decide_finding_exception).
--   Tudo na trilha (findings_audit).
--
--   Teste: supabase/tests/regressao/r32_c23_achados.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 059.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Achado guarda a resposta, o parecer e se é bloqueio --------------------------------------
alter table public.findings drop constraint if exists findings_answer_check;
alter table public.findings add constraint findings_answer_check check (answer in ('nao', 'parcial', 'sim', 'na'));
alter table public.findings
  add column if not exists review     text check (review in ('comprova', 'so_declara', 'insuficiente', 'contradiz', 'na_aceito', 'na_recusado')),
  add column if not exists is_blocker boolean not null default false;
comment on column public.findings.is_blocker is 'C2.3: achado de controle de bloqueio aplicável; nasce crítico e só CISO ou comitê rebaixa ou descarta.';
-- Achados de regra que já existem: marca os de bloqueio (a severidade antiga não muda).
update public.findings f set is_blocker = true
 where f.origin = 'regra' and not f.is_blocker
   and exists (select 1 from public.score_blockers b where b.id = f.control_code and b.active);
grant select (review, is_blocker) on public.findings to authenticated;

-- 2. Regra de achado v2 -------------------------------------------------------------------------
create or replace function public.generate_findings(p_assessment uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
  where public.control_fails(x.answer, x.review) or (x.answer = 'na' and x.blocker and x.review is distinct from 'na_aceito')
  on conflict (assessment_id, item_position) where assessment_id is not null and item_position is not null
  do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.generate_findings(uuid) from public, anon, authenticated;

-- 3. Rebaixar ou descartar: limites pela API ------------------------------------------------------
--   Não é security definer de propósito: current_user = 'authenticated' quer dizer
--   UPDATE direto pela API; dentro de decide_finding_exception current_user é o dono.
create or replace function public.findings_severity_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old int := array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity);
  v_new int := array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity);
begin
  if current_user <> 'authenticated' or auth.uid() is null then
    return new;
  end if;
  if new.is_blocker is distinct from old.is_blocker or new.review is distinct from old.review then
    raise exception 'Achado de bloqueio: marca e parecer de origem são gravados pelo banco';
  end if;
  if old.is_blocker and v_new < v_old then
    raise exception 'Achado de bloqueio: só CISO ou comitê rebaixa a severidade';
  end if;
  if v_new < v_old - 1 then
    raise exception 'Achado: rebaixar mais de um nível de severidade pede CISO ou comitê';
  end if;
  if old.is_blocker and new.status = 'descartado' and old.status <> 'descartado' then
    raise exception 'Achado de bloqueio: só CISO ou comitê descarta';
  end if;
  return new;
end;
$$;
revoke all on function public.findings_severity_guard() from public, anon, authenticated;
drop trigger if exists findings_severity_guard on public.findings;
create trigger findings_severity_guard
  before update on public.findings
  for each row execute function public.findings_severity_guard();

-- 4. Segunda pessoa: CISO ou comitê rebaixa ou descarta -----------------------------------------
create or replace function public.decide_finding_exception(p_finding uuid, p_severity text, p_discard boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
    update public.findings set severity = p_severity, severity_reason = left(v_note, 500) where id = p_finding;
  end if;
end;
$$;
revoke all on function public.decide_finding_exception(uuid, text, boolean, text) from public, anon;
grant execute on function public.decide_finding_exception(uuid, text, boolean, text) to authenticated;

commit;
