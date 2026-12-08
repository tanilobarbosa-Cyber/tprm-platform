-- =====================================================================
-- TPRM Platform - Migration 030: integração entre sistemas (I2d rev. 2)
--
--   Pergunta no cadastro do fornecedor: "O sistema do fornecedor vai se
--   integrar aos sistemas internos da empresa?" (sim / nao / nao_sei).
--   Duas fontes: o analista (no cadastro) e o fornecedor (no portal).
--   Vale a resposta mais conservadora: "sim" de qualquer lado conta como
--   "sim" até o analista registrar por escrito por que vale o "não".
--
--   Efeito no tier (SPEC 5.1a, decisões provisórias de 08/12/2026):
--     * sim  -> nível de acesso = pior cenário (dados ou lógico), nunca
--               abaixo do que o analista marcou;
--     * nao_sei / sem resposta -> no mínimo "dados" e tier PROVISÓRIO;
--     * integração essencial com acesso lógico -> no mínimo Tier 2.
--   Nada trava a avaliação: concluir com a pergunta em aberto só pede um
--   motivo (gravado), e divergência entre as fontes vira achado INT-v1.
--   Só dados sintéticos. Aditiva: o código antigo continua funcionando.
-- =====================================================================

alter table public.vendors
  add column integration_answer_analyst text
    check (integration_answer_analyst in ('sim', 'nao', 'nao_sei')),
  add column integration_analyst_by     uuid references auth.users (id) on delete set null,
  add column integration_analyst_at     timestamptz,
  add column integration_answer_vendor  text
    check (integration_answer_vendor in ('sim', 'nao', 'nao_sei')),
  add column integration_vendor_at      timestamptz,
  add column integration_scenarios      text[] not null default '{}'
    check (integration_scenarios <@ array['api', 'conector', 'saas', 'addon', 'arquivo',
                                          'rede_vpn', 'agente', 'banco_dados']),
  add column integration_essential      boolean not null default false,
  add column integration_override_reason text
    check (char_length(integration_override_reason) <= 1000),
  add column integration_effective      text not null default 'nao_sei'
    check (integration_effective in ('sim', 'nao', 'nao_sei')),
  add column integration_divergent      boolean not null default false,
  add column effective_access_level     text
    check (effective_access_level in ('nenhum', 'dados', 'logico')),
  add column tier_provisional           boolean not null default false;

comment on column public.vendors.integration_answer_analyst is
  'Integração entre sistemas, resposta do analista (cadastro). Ver migração 030.';
comment on column public.vendors.integration_answer_vendor is
  'Integração entre sistemas, resposta do fornecedor (portal). Só muda por vendor_set_integration().';
comment on column public.vendors.integration_effective is
  'Resposta que vale para o tier: a mais conservadora entre analista e fornecedor. Calculada, nunca enviada.';

alter table public.assessments
  add column integration_open_reason text check (char_length(integration_open_reason) <= 1000),
  add column integration_open_by     uuid references auth.users (id) on delete set null,
  add column integration_open_at     timestamptz;

-- ---------------------------------------------------------------------
-- Scenario -> access level. Read-only exchanges are "dados"; anything that
-- runs inside or writes into our systems is "logico".
-- ---------------------------------------------------------------------
create or replace function public.integration_access_level(p_scenarios text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_scenarios && array['conector', 'rede_vpn', 'agente', 'addon', 'banco_dados'] then 'logico'
    else 'dados'
  end;
$$;

-- ---------------------------------------------------------------------
-- vendors_compute: same as 002, plus the integration rules above.
-- ---------------------------------------------------------------------
create or replace function public.vendors_compute()
returns trigger
language plpgsql
set search_path = ''
as $$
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
  elsif current_setting('tprm.vendor_integration', true) is distinct from 'on' then
    new.integration_answer_vendor := null;
    new.integration_vendor_at := null;
  end if;
  if current_setting('tprm.vendor_integration', true) = 'on' and tg_op = 'UPDATE' then
    -- Only vendor_set_integration() reaches here; it sets the GUC locally.
    new.integration_answer_vendor := nullif(current_setting('tprm.vendor_integration_answer', true), '');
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
  end if;

  new.tier_score := v_score;
  new.tier := v_tier;

  if v_tier is null then
    new.next_review_at := null;
  elsif tg_op = 'INSERT' or old.tier is distinct from v_tier or new.next_review_at is null then
    new.next_review_at := current_date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 else 36 end);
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
$$;

-- Existing vendors: the analyst's answer is derived from the old "nível de
-- acesso" (nenhum -> nao, dados/logico -> sim, no scenario invented), so no
-- existing tier changes. Vendors without tiering stay "nao_sei".
update public.vendors
   set integration_answer_analyst = case t_access_level when 'nenhum' then 'nao' else 'sim' end
 where t_access_level is not null and integration_answer_analyst is null;

-- ---------------------------------------------------------------------
-- Vendor answer from the portal. The vendor contact can only answer for
-- its own vendor, with an open assessment, and never lowers the tier alone.
-- ---------------------------------------------------------------------
create or replace function public.vendor_set_integration(p_answer text, p_scenarios text[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
                  where a.vendor_id = v_c.vendor_id and a.status in ('enviado', 'em_andamento')) then
    raise exception 'Não há questionário aberto para este fornecedor';
  end if;
  perform set_config('tprm.vendor_integration', 'on', true);
  perform set_config('tprm.vendor_integration_answer', p_answer, true);
  -- Scenarios declared by the vendor are added to the analyst's, never removed.
  update public.vendors
     set integration_scenarios = case when p_answer = 'sim'
           then (select coalesce(array_agg(distinct s), '{}') from unnest(integration_scenarios || coalesce(p_scenarios, '{}')) s)
           else integration_scenarios end
   where id = v_c.vendor_id;
  perform set_config('tprm.vendor_integration', 'off', true);
end;
$$;

revoke all on function public.vendor_set_integration(text, text[]) from public, anon;
grant execute on function public.vendor_set_integration(text, text[]) to authenticated;

create or replace function public.vendor_integration()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('answer', v.integration_answer_vendor, 'scenarios', v.integration_scenarios,
                            'answered_at', v.integration_vendor_at)
  from public.vendors v
  where v.id = (public.current_vendor_contact()).vendor_id;
$$;

revoke all on function public.vendor_integration() from public, anon;
grant execute on function public.vendor_integration() to authenticated;

-- ---------------------------------------------------------------------
-- Conclude with the question still open: reason, recorded and audited.
-- ---------------------------------------------------------------------
create or replace function public.ack_integration_open(p_assessment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'Motivo obrigatório (mínimo 10 caracteres) para concluir com a integração em aberto';
  end if;
  update public.assessments
     set integration_open_reason = left(v_reason, 1000), integration_open_by = auth.uid(), integration_open_at = now()
   where id = p_assessment and status = 'em_revisao';
  if not found then
    raise exception 'Esta avaliação não está em revisão';
  end if;
end;
$$;

revoke all on function public.ack_integration_open(uuid, text) from public, anon;
grant execute on function public.ack_integration_open(uuid, text) to authenticated;

-- review_assessment: as in 008, plus the integration checks on "concluir".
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

-- assessments uses column-level SELECT grants (migration 006).
grant select (integration_open_reason, integration_open_by, integration_open_at) on public.assessments to authenticated;
