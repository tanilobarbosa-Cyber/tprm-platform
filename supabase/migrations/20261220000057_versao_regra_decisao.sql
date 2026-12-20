-- =====================================================================
-- TPRM Platform - Migração 057: versão da regra na avaliação e na decisão, e revisão das afetadas
--
--   Etapa 1b, fatia C1.5 do ROADMAP (auditoria 2.4, "regra de transição").
--
--   Problema: scorecard_compute recalcula ao vivo. Depois das regras
--   I3-v2.1 a v2.4 (migrações 052 a 056), uma decisão vigente pode mostrar
--   na tela um veredito calculado diferente do que estava na foto quando
--   foi decidida. Sem dizer por qual regra cada decisão foi tomada, isso
--   parece adulteração para um auditor; e ninguém revisa as decisões que a
--   regra nova mudaria.
--
--   Correção:
--     1. assessments.rule_version: gravada pelo banco quando a avaliação é
--        concluída (gatilho; ninguém grava pela API).
--     2. vendor_decisions.rule_version: gravada por decide_vendor. Decisões
--        antigas recebem a versão da foto (snapshot) ou "anterior-I3-v2.1";
--        avaliações concluídas antes desta migração ficam "anterior-057".
--     3. decisions_rule_drift(): lista as decisões vigentes cujo veredito
--        calculado hoje difere do calculado na decisão, ou que foram tomadas
--        por outra versão da regra, no escopo de quem pergunta.
--     4. review_decision_rule(decisão, resultado, nota): o analista registra,
--        por escrito, "confirmada" (a decisão segue, com o motivo) ou
--        "reavaliar" (o analista envia novo questionário). Uma revisão por
--        decisão e versão; tabela append-only, na trilha.
--   A foto da decisão (snapshot) continua imutável: a revisão é um registro
--   novo ao lado dela, nunca uma edição.
--
--   Teste: supabase/tests/regressao/r24_c15_versao_regra.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 056.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Versão da regra na avaliação concluída ------------------------------------------------------
alter table public.assessments add column if not exists rule_version text;
comment on column public.assessments.rule_version is 'C1.5: versão da regra da nota (scorecard_rule_version) quando a avaliação foi concluída. Gravada pelo banco.';
grant select (rule_version) on public.assessments to authenticated;

-- Concluídas antes desta migração: versão não registrada, marcada como tal (não inventa). Roda antes do gatilho.
update public.assessments set rule_version = 'anterior-057'
 where status = 'concluido' and rule_version is null;

create or replace function public.assessments_rule_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'concluido' and old.status is distinct from 'concluido' then
    new.rule_version := public.scorecard_rule_version();
  elsif new.rule_version is distinct from old.rule_version then
    new.rule_version := old.rule_version;  -- ninguém troca a versão depois
  end if;
  return new;
end;
$$;
revoke all on function public.assessments_rule_version() from public, anon, authenticated;
drop trigger if exists assessments_rule_version on public.assessments;
create trigger assessments_rule_version before update on public.assessments
  for each row execute function public.assessments_rule_version();


-- 2. Versão da regra na decisão ------------------------------------------------------------------
alter table public.vendor_decisions add column if not exists rule_version text;
comment on column public.vendor_decisions.rule_version is 'C1.5: versão da regra da nota usada na decisão (da foto do perfil de risco).';
update public.vendor_decisions
   set rule_version = coalesce(snapshot -> 'config' ->> 'rule_version', 'anterior-I3-v2.1')
 where rule_version is null;

-- 3. Revisão por escrito das decisões afetadas pela regra nova -----------------------------------
create table if not exists public.decision_rule_reviews (
  id            uuid primary key default gen_random_uuid(),
  decision_id   uuid not null references public.vendor_decisions (id) on delete restrict,
  rule_version  text not null,
  outcome       text not null check (outcome in ('confirmada', 'reavaliar')),
  computed_then text not null,
  computed_now  text not null,
  note          text not null check (char_length(note) between 10 and 2000),
  reviewed_by   uuid not null references auth.users (id),
  reviewed_at   timestamptz not null default now(),
  constraint decision_rule_reviews_once unique (decision_id, rule_version)
);
comment on table public.decision_rule_reviews is 'C1.5: decisão vigente revisada por escrito depois de uma regra nova da nota (confirmada ou reavaliar). Append-only.';

drop trigger if exists decision_rule_reviews_audit on public.decision_rule_reviews;
create trigger decision_rule_reviews_audit
  after insert or update or delete on public.decision_rule_reviews
  for each row execute function public.audit_row_change();

alter table public.decision_rule_reviews enable row level security;
alter table public.decision_rule_reviews force row level security;
drop policy if exists decision_rule_reviews_select on public.decision_rule_reviews;
create policy decision_rule_reviews_select on public.decision_rule_reviews
  for select to authenticated using (
    (select public.is_member()) and exists (
      select 1 from public.vendor_decisions d where d.id = decision_id and public.can_see_vendor(d.vendor_id)));
revoke all on public.decision_rule_reviews from anon, authenticated;
grant select on public.decision_rule_reviews to authenticated;

-- Decisões vigentes que a regra atual mudaria (ou tomadas por outra versão), no escopo de quem pergunta.
create or replace function public.decisions_rule_drift()
returns table (decision_id uuid, vendor_id uuid, vendor_name text, assessment_id uuid, decided_at timestamptz,
               decision_rule text, current_rule text, computed_then text, computed_now text, verdict text,
               verdict_changes boolean, reviewed_outcome text, reviewed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.vendor_id, v.name, d.assessment_id, d.decided_at,
         d.rule_version, public.scorecard_rule_version(), d.computed_verdict, c.now_verdict, d.verdict,
         c.now_verdict is distinct from d.computed_verdict,
         r.outcome, r.reviewed_at
    from public.vendor_decisions d
    join public.vendors v on v.id = d.vendor_id
    cross join lateral (select public.scorecard_compute(d.assessment_id) ->> 'computed_verdict' as now_verdict) c
    left join public.decision_rule_reviews r on r.decision_id = d.id and r.rule_version = public.scorecard_rule_version()
   where public.is_member()
     and public.can_see_vendor(d.vendor_id)
     and d.status = 'vigente'
     and (d.rule_version is distinct from public.scorecard_rule_version()
          or c.now_verdict is distinct from d.computed_verdict)
   order by (c.now_verdict is distinct from d.computed_verdict) desc, d.decided_at;
$$;
revoke all on function public.decisions_rule_drift() from public, anon;
grant execute on function public.decisions_rule_drift() to authenticated;

create or replace function public.review_decision_rule(p_decision uuid, p_outcome text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d    public.vendor_decisions%rowtype;
  v_now  text;
  v_note text := btrim(coalesce(p_note, ''));
  v_id   uuid;
begin
  if not coalesce(public.app_role() = 'analyst', false) then
    raise exception 'Somente o analista decide o fornecedor (o admin administra o sistema, não aplica a régua de risco)';
  end if;
  if p_outcome not in ('confirmada', 'reavaliar') then
    raise exception 'Revisão da regra: escolha "confirmada" ou "reavaliar"';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision;
  if not found or not public.can_see_vendor(v_d.vendor_id) or v_d.status <> 'vigente' then
    raise exception 'Revisão da regra: a decisão não existe ou não está vigente';
  end if;
  if exists (select 1 from public.decision_rule_reviews
              where decision_id = p_decision and rule_version = public.scorecard_rule_version()) then
    raise exception 'Revisão da regra: esta decisão já foi revisada na regra %', public.scorecard_rule_version();
  end if;
  v_now := public.scorecard_compute(v_d.assessment_id) ->> 'computed_verdict';
  insert into public.decision_rule_reviews (decision_id, rule_version, outcome, computed_then, computed_now, note, reviewed_by)
  values (p_decision, public.scorecard_rule_version(), p_outcome, v_d.computed_verdict, coalesce(v_now, '-'), left(v_note, 2000), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.review_decision_rule(uuid, text, text) from public, anon;
grant execute on function public.review_decision_rule(uuid, text, text) to authenticated;

-- 4. Decisão grava a versão da regra (corpo da 056, mais a coluna) --------------------------------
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
                                       verdict, is_exception, justification, status, decided_by, rule_version)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid(), v_snap -> 'config' ->> 'rule_version')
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
