-- 100: tier e fornecedor crítico (regras R3 e R13, aprovadas em 30/12/2026; itens 4, 5, 32, 57 e 68).
--
-- R3. Só o comitê tira a marca de crítico, e a decisão que já esperava o comitê continua com ele.
--     Queda de tier vira pedido, com motivo, e o CISO aprova. Tier que sobe segue direto, com motivo.
--     "Trata dado sensível em escala" com dado pessoal "nenhum" ou "comum" é recusado.
-- R13. Fornecedor crítico é reavaliado a cada 12 meses, em qualquer tier.
-- Item 32. O bloqueio de Tier 1 vale também para o fornecedor crítico.
-- Item 4. Controle obrigatório aprovado depois do questionário vale na próxima decisão.
--
-- Exceção escrita: a resposta de integração do fornecedor no portal pode mudar o tier sem pedido. Ela só
-- completa o "ainda não sei" do analista ou desfaz uma resposta do próprio fornecedor; vale a mais restrita.
-- Pode rodar de novo sem efeito colateral. Nenhum tier existente muda.

-- 1. Meses até a reavaliação, num lugar só
create or replace function private.vendor_review_months(p_tier int, p_critical boolean)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_critical, false) then 12 when p_tier = 2 then 24 when p_tier = 3 then 36 else 12 end;
$$;
revoke all on function private.vendor_review_months(int, boolean) from public;
grant execute on function private.vendor_review_months(int, boolean) to authenticated, service_role;  -- vendors_compute roda como quem grava

-- 2. Pedido de queda de tier
create table if not exists public.vendor_tier_requests (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  from_tier     smallint not null,
  to_tier       smallint not null,
  before        jsonb not null,
  after         jsonb not null,
  reason        text not null check (char_length(reason) between 10 and 450),
  status        text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  requested_by  uuid not null references auth.users (id),
  requested_at  timestamptz not null default now(),
  decided_by    uuid references auth.users (id),
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  check (to_tier > from_tier)
);
comment on table public.vendor_tier_requests is 'R3 (100): queda de tier pedida pela equipe, pendente até o CISO decidir. Só função grava.';
create unique index if not exists vendor_tier_requests_one_open on public.vendor_tier_requests (vendor_id) where status = 'pendente';
create index if not exists vendor_tier_requests_vendor_idx on public.vendor_tier_requests (vendor_id, requested_at desc);

drop trigger if exists vendor_tier_requests_audit on public.vendor_tier_requests;
create trigger vendor_tier_requests_audit after insert or update or delete on public.vendor_tier_requests
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.vendor_tier_requests;
create trigger zz_block_visitor_writes before insert or update or delete on public.vendor_tier_requests
  for each statement execute function public.block_visitor_writes();
drop trigger if exists vendor_tier_requests_close_notices on public.vendor_tier_requests;
create trigger vendor_tier_requests_close_notices after update of status on public.vendor_tier_requests
  for each row execute function private.close_approval_notices();
alter table public.vendor_tier_requests enable row level security;
alter table public.vendor_tier_requests force row level security;
revoke all on public.vendor_tier_requests from anon, authenticated;
grant select on public.vendor_tier_requests to authenticated;
drop policy if exists vendor_tier_requests_select on public.vendor_tier_requests;
create policy vendor_tier_requests_select on public.vendor_tier_requests for select to authenticated
  using ((select public.sees_all_vendors()) or public.can_see_vendor(vendor_id));

-- 3. Reavaliação: crítico a cada 12 meses, em qualquer tier (R13)
CREATE OR REPLACE FUNCTION public.vendors_compute()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  elsif private.op_get('tprm.vendor_integration') is distinct from 'on' then
    new.integration_answer_vendor := null;
    new.integration_vendor_at := null;
  end if;
  if private.op_get('tprm.vendor_integration') = 'on' and tg_op = 'UPDATE' then
    -- Only vendor_set_integration() reaches here; it sets the GUC locally.
    new.integration_answer_vendor := nullif(private.op_get('tprm.vendor_integration_answer'), '');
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
    -- 052 (C1.1): piso de Tier 1 para dado sensível em escala ou acesso lógico.
    if (new.t_data_type = 'sensivel' and new.t_volume in ('medio', 'alto')) or v_access = 'logico' then
      v_tier := 1;
    end if;
  end if;

  new.tier_score := v_score;
  new.tier := v_tier;

  if v_tier is null then
    new.next_review_at := null;
  elsif tg_op = 'INSERT' or old.tier is distinct from v_tier or new.next_review_at is null then
    new.next_review_at := (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => private.vendor_review_months(v_tier, new.is_critical));
    -- 072 (G-08): mudança de cadastro nunca adia uma reavaliação já marcada; só antecipa
    if tg_op = 'UPDATE' and old.next_review_at is not null then
      new.next_review_at := least(old.next_review_at, new.next_review_at);
    end if;
  end if;
  -- 100 (R13): virou crítico, a reavaliação cai para no máximo 12 meses.
  if tg_op = 'UPDATE' and new.is_critical and not old.is_critical and v_tier is not null then
    new.next_review_at := least(old.next_review_at, (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => private.vendor_review_months(v_tier, true)));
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
$function$;

CREATE OR REPLACE FUNCTION public.decision_activate(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid;
  v_tier   smallint;
  v_crit   boolean;
  v_next   date;
begin
  select d.vendor_id, v.tier, v.is_critical into v_vendor, v_tier, v_crit
    from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
   where d.id = p_id;
  v_next := (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => private.vendor_review_months(v_tier, v_crit));
  update public.vendor_decisions d set status = 'substituida'
   where d.vendor_id = v_vendor and d.status = 'vigente' and d.id <> p_id;
  update public.vendor_decisions
     set status = 'vigente',
         valid_until = case when is_exception then least(exception_valid_until, v_next) else v_next end
   where id = p_id;
  -- 099: a reavaliação é no fim da decisão; na exceção, no fim dela.
  update public.vendors set next_review_at = (select valid_until from public.vendor_decisions where id = p_id) where id = v_vendor;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendors_lifecycle_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() then
    return new; -- SQL Editor (carga, correção): caminho confiável, ainda na trilha
  end if;
  if new.status in ('em_contratacao', 'ativo')
     and (tg_op = 'INSERT' or new.status is distinct from old.status)
     and not public.vendor_has_valid_decision(new.id) then
    raise exception 'Ciclo de vida: para "Em contratação" ou "Ativo" o fornecedor precisa de decisão vigente, não vetada e dentro da validade';
  end if;
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if new.next_review_at is distinct from old.next_review_at and new.tier is not distinct from old.tier
       and not (new.is_critical and not old.is_critical) then  -- 100: marcar crítico antecipa a data (vendors_compute)
      raise exception 'Ciclo de vida: a data da reavaliação é calculada pelo banco (tier e decisão) e não muda à mão';
    end if;
    if old.is_critical and not new.is_critical then
      raise exception 'Ciclo de vida: só o comitê desmarca fornecedor crítico';
    end if;
  end if;
  return new;
end;
$function$;

-- 4. Crítico: só o comitê desmarca, e o pedido aberto continua com o comitê (R3)
CREATE OR REPLACE FUNCTION public.vendors_critical_decision_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.is_critical and not old.is_critical then
    update public.vendor_decisions
       set status = 'pendente', approved_by = null, approved_at = null,
           exception_valid_until = null, valid_until = null,
           approval_note = 'Voltou ao comitê: o fornecedor passou a crítico',
           approval_reasons = array_append(array_remove(coalesce(approval_reasons, case when is_exception then array['veredito'] else '{}' end), 'critico'), 'critico')
     where vendor_id = new.id and verdict <> 'vetado' and status = 'vigente'
       and approved_role is distinct from 'committee';
    -- 100 (R13): a que continua em vigor vale no máximo 12 meses.
    update public.vendor_decisions
       set valid_until = (now() at time zone 'America/Sao_Paulo')::date + interval '12 months'
     where vendor_id = new.id and status = 'vigente'
       and valid_until > ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date;
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.uncheck_vendor_critical(p_vendor uuid, p_justification text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_just text := btrim(coalesce(p_justification, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() = 'committee', false)) then
    raise exception 'Ciclo de vida: só o comitê desmarca fornecedor crítico';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para marcar ou desmarcar fornecedor crítico';
  end if;
  if not public.can_see_vendor(p_vendor) then
    raise exception 'Ciclo de vida: fornecedor não encontrado';
  end if;
  -- 100 (R3): decisão que já esperava o comitê continua com ele.
  update public.vendor_decisions
     set approval_reasons = array_append(coalesce(approval_reasons, case when is_exception then array['veredito'] else '{}' end), 'critico')
   where vendor_id = p_vendor and status = 'pendente' and not ('critico' = any (coalesce(approval_reasons, '{}')));
  update public.vendors set is_critical = false, critical_justification = left(v_just, 1000)
   where id = p_vendor and is_critical;
  if not found then
    raise exception 'Ciclo de vida: este fornecedor não está marcado como crítico';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_decisions_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.id is distinct from old.id or new.vendor_id is distinct from old.vendor_id
     or new.assessment_id is distinct from old.assessment_id or new.snapshot is distinct from old.snapshot
     or new.final_score is distinct from old.final_score or new.grade is distinct from old.grade
     or new.computed_verdict is distinct from old.computed_verdict or new.verdict is distinct from old.verdict
     or new.is_exception is distinct from old.is_exception or new.justification is distinct from old.justification
     or new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
     or new.rule_version is distinct from old.rule_version or new.model_version is distinct from old.model_version
     or new.config_sha256 is distinct from old.config_sha256 or new.model_hash_ok is distinct from old.model_hash_ok
     or new.decided_by_name is distinct from old.decided_by_name or new.decided_by_role is distinct from old.decided_by_role
     or (new.approval_reasons is distinct from old.approval_reasons
         and not (old.status = 'vigente' and new.status = 'pendente')
         -- 100: a marca de crítico saiu com o pedido aberto; ele continua com o comitê.
         and not (old.status = 'pendente' and new.status = 'pendente'
                  and new.approval_reasons = array_append(coalesce(old.approval_reasons, case when old.is_exception then array['veredito'] else '{}' end), 'critico'))) then
    raise exception 'Decisão registrada não muda: a foto, o veredito, a justificativa, o autor e a versão do modelo ficam como foram gravados. Registre uma decisão nova';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.approve_vendor_decision(p_decision uuid, p_approve boolean, p_note text, p_valid_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_d        public.vendor_decisions%rowtype;
  v_note     text := btrim(coalesce(p_note, ''));
  v_critical boolean;
  v_role     text := public.app_role();
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and v_role in ('ciso', 'committee'), false) then
    raise exception 'Só CISO ou comitê assina a decisão do fornecedor';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision for update;
  if not found or v_d.status <> 'pendente' then
    raise exception 'Esta decisão não está pendente';
  end if;
  select is_critical into v_critical from public.vendors where id = v_d.vendor_id;
  -- 100 (R3): vale também para o pedido feito quando o fornecedor era crítico.
  if (coalesce(v_critical, false) or 'critico' = any (coalesce(v_d.approval_reasons, '{}'))) and v_role <> 'committee' then
    raise exception 'Só o comitê assina a decisão de fornecedor crítico, mesmo que a marca tenha saído depois do pedido';
  end if;
  if v_d.decided_by = auth.uid() then
    raise exception 'Segregação de funções: quem decidiu não assina a própria decisão';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  -- 099: risco que passou do limite depois do pedido pede exceção com validade, não assinatura simples.
  if p_approve and not v_d.is_exception and jsonb_array_length(private.vendor_risks_above(v_d.vendor_id)) > 0 then
    raise exception 'O quadro mudou desde o pedido: há risco acima do limite. Recuse com o motivo, e o analista registra a decisão de novo';
  end if;
  if p_approve and v_d.is_exception and (p_valid_until is null or p_valid_until <= (now() at time zone 'America/Sao_Paulo')::date
                    or p_valid_until > ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date) then
    raise exception 'Validade da exceção obrigatória: entre amanhã e 12 meses';
  end if;
  update public.vendor_decisions
     set approved_by = auth.uid(), approved_at = now(), approval_note = left(v_note, 1000),
         exception_valid_until = case when p_approve and v_d.is_exception then p_valid_until end,
         status = case when p_approve then status else 'recusada' end
   where id = p_decision;
  if p_approve then
    perform public.decision_activate(p_decision);
  end if;
end;
$function$;

-- 5. Bloqueio de Tier 1 vale também para o fornecedor crítico (item 32)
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
    and (b.tier_max is null or case when v_v.is_critical then 1 else coalesce(v_v.tier, 1) end <= b.tier_max)
    and (not b.only_sensitive or v_v.t_data_type = 'sensivel');

  -- 054 (C1.3): bloqueio aplicável que não está no questionário = "não avaliado"; não aprova.
  v_blockers := v_blockers || coalesce((
    select jsonb_agg(jsonb_build_object('code', b.id, 'title', coalesce(c.title, b.id),
             'reason', 'Não avaliado: o controle de bloqueio não está no questionário. ' || b.reason,
             'answer', null, 'review', null, 'missing', true) order by b.id)
      from public.score_blockers b
      left join public.controls c on c.code = b.id
     where b.active
       and (b.tier_max is null or case when v_v.is_critical then 1 else coalesce(v_v.tier, 1) end <= b.tier_max)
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

CREATE OR REPLACE FUNCTION public.generate_findings(p_assessment uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                      and (b.tier_max is null or case when v.is_critical then 1 else coalesce(v.tier, 1) end <= b.tier_max)
                      and (not b.only_sensitive or v.t_data_type = 'sensivel')) blocker
      from public.assessment_answers ans
      join public.assessments a on a.id = ans.assessment_id
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = ans.position
      left join public.answer_reviews r on r.assessment_id = ans.assessment_id and r.position = ans.position
     where ans.assessment_id = p_assessment
  ) x
  where public.control_fails(x.answer, x.review) or (x.answer = 'na' and x.blocker and not coalesce(public.gate_na_accepted(x.assessment_id, x.position, x.review), false))
  on conflict (assessment_id, item_position) where assessment_id is not null and item_position is not null
  do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.item_accepts_na(p_assessment uuid, p_position integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not exists (
    select 1
      from public.assessments a
      join public.vendors v on v.id = a.vendor_id
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = p_position
     where a.id = p_assessment
       and (it.mandatory_effect is not null
            or exists (select 1 from public.score_blockers b
                        where b.id = it.code and b.active
                          and (b.tier_max is null or case when v.is_critical then 1 else coalesce(v.tier, 1) end <= b.tier_max)
                          and (not b.only_sensitive or v.t_data_type = 'sensivel'))));
$function$;

CREATE OR REPLACE FUNCTION public.create_questionnaire(p_name text, p_frameworks uuid[], p_tier integer DEFAULT NULL::integer, p_solution text DEFAULT NULL::text, p_vendor uuid DEFAULT NULL::uuid, p_profile uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id   uuid;
  v_n    int;
  v_data text;
  v_int  text;
  v_vt   smallint;
  v_crit boolean;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode montar questionário';
  end if;
  if p_frameworks is null or cardinality(p_frameworks) = 0 then
    raise exception 'Escolha pelo menos um framework';
  end if;
  select t_data_type, integration_effective, tier, is_critical into v_data, v_int, v_vt, v_crit from public.vendors where id = p_vendor;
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
       and (b.tier_max is null or case when v_crit then 1 else coalesce(v_vt, p_tier, 1) end <= b.tier_max)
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
$function$;

CREATE OR REPLACE FUNCTION public.preview_questionnaire_extras(p_frameworks uuid[], p_tier integer DEFAULT NULL::integer, p_solution text DEFAULT NULL::text, p_vendor uuid DEFAULT NULL::uuid)
 RETURNS TABLE(control_id uuid, code text, domain text, question text, kind text, effect text, in_frameworks boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid := p_vendor;
  v_data text;
  v_int  text;
  v_vt   smallint;
  v_crit boolean;
begin
  if not public.is_member() then
    return;
  end if;
  if v_vendor is not null and not public.can_see_vendor(v_vendor) then
    v_vendor := null;
  end if;
  select t_data_type, integration_effective, tier, is_critical into v_data, v_int, v_vt, v_crit from public.vendors where id = v_vendor;

  return query
  with mand as (
    select m.control_id, m.effect from public.mandatory_controls m
     where m.status = 'aprovado' and public.mandatory_applies(m, coalesce(v_vt, p_tier), p_solution, v_data, v_int)
  ), regular as (
    select q.control_id from public.preview_questionnaire(coalesce(p_frameworks, '{}'), p_tier, p_solution) q
  )
  -- obrigatórias da empresa: todas as que valem, dentro ou fora das normas escolhidas
  select c.id, c.code, c.domain, c.question, 'obrigatoria'::text, mand.effect,
         exists (select 1 from regular g where g.control_id = c.id)
    from public.controls c join mand on mand.control_id = c.id
   where c.active
  union all
  -- bloqueios do tier que ficariam de fora (mesma condição da 054)
  select c.id, c.code, c.domain, c.question, 'bloqueio'::text, null::text, false
    from public.controls c
    join public.score_blockers b on b.id = c.code and b.active
   where c.active
     and (b.tier_max is null or case when v_crit then 1 else coalesce(v_vt, p_tier, 1) end <= b.tier_max)
     and (not b.only_sensitive or v_vendor is null or v_data = 'sensivel')
     and not exists (select 1 from regular g where g.control_id = c.id)
     and not exists (select 1 from mand where mand.control_id = c.id)
   order by 5 desc, 2;
end;
$function$;

-- 6. Controle obrigatório em vigor no dia da decisão, mesmo fora do questionário antigo (item 4)
CREATE OR REPLACE FUNCTION public.mandatory_status(p_assessment uuid)
 RETURNS TABLE(item_position smallint, code text, title text, effect text, answer text, review_verdict text, result text, risk_id uuid, risk_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with alvo as (
    -- As marcadas no questionário, e as aprovadas depois dele enquanto não há decisão pendente ou vigente.
    select a.id as assessment_id, it.position, it.code, it.title, it.mandatory_effect as effect
      from public.assessments a
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.mandatory_effect is not null
     where a.id = p_assessment
    union all
    select a.id, it.position, c.code, c.title, m.effect
      from public.assessments a
      join public.vendors v on v.id = a.vendor_id
      join public.mandatory_controls m on m.status = 'aprovado'
       and public.mandatory_applies(m, v.tier, v.solution_type, v.t_data_type, v.integration_effective)
      join public.controls c on c.id = m.control_id and c.active
      left join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.control_id = m.control_id
     where a.id = p_assessment and it.mandatory_effect is null
       and not exists (select 1 from public.vendor_decisions d where d.assessment_id = a.id and d.status in ('pendente', 'vigente'))
  )
  select it.position, it.code, it.title, it.effect, ans.answer, rv.verdict,
         case  -- 053: regra única (control_fails); Tier 3 por declaração usa o tier do FORNECEDOR
           when it.position is null and it.effect = 'exige_aceite' and vr.status = 'aceito' then 'aceito'
           when it.position is null then 'nao_perguntado'
           when ans.answer is null then 'pendente'
           when (public.control_fails(ans.answer, rv.verdict) or (ans.answer = 'na' and not coalesce(public.gate_na_accepted(a.id, it.position, rv.verdict), false)))
                and it.effect = 'exige_aceite' and vr.status = 'aceito' then 'aceito'
           when public.control_fails(ans.answer, rv.verdict)
                or (ans.answer = 'na' and not coalesce(public.gate_na_accepted(a.id, it.position, rv.verdict), false)) then 'nao_atende'
           when ans.answer = 'sim' and (rv.verdict = 'comprova' or (coalesce(v.tier, 1) = 3 and rv.verdict = 'so_declara')) then 'atende'
           else 'pendente'
         end,
         vr.id, vr.status
    from public.assessments a
    join public.vendors v on v.id = a.vendor_id
    join alvo it on it.assessment_id = a.id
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
   order by it.position nulls last, it.code;
$function$;

CREATE OR REPLACE FUNCTION public.decide_vendor(p_assessment uuid, p_verdict text, p_justification text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_tier     smallint;
  v_critical boolean;
  v_risks    jsonb;
  v_reasons  text[] := '{}';
begin
  if not (public.has_mfa() and coalesce(public.app_role() = 'analyst', false)) then  -- 051: admin fora; 072: MFA na entrada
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
             case when s.result = 'nao_perguntado'
                  then 'aprovado depois deste questionário, que não tem a pergunta. Envie um questionário novo'
                  when s.effect = 'eliminatorio'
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
  -- 099 (R2): aprovar com risco acima do limite também é exceção; Tier 1 e crítico pedem assinatura.
  select tier, coalesce(is_critical, false) into v_tier, v_critical from public.vendors where id = v_a.vendor_id;
  v_risks := private.vendor_risks_above(v_a.vendor_id);
  if p_verdict <> 'vetado' then
    v_reasons := array_remove(array[
      case when v_rank_p < v_rank_c then 'veredito' end,
      case when jsonb_array_length(v_risks) > 0 then 'risco_acima' end,
      case when v_tier = 1 then 'tier1' end,
      case when v_critical then 'critico' end], null);
  end if;
  v_exc := v_reasons && array['veredito', 'risco_acima'];
  v_snap := v_snap || jsonb_build_object('risks_above', v_risks, 'vendor_critical', v_critical,
    'vendor_findings', private.vendor_open_findings(v_a.vendor_id, p_assessment),
    'conflicts', private.answer_conflicts(p_assessment),
    'previous_refusals', private.decision_refusals(p_assessment));

  if v_plan then
    select count(*) into v_missing from public.findings f
     where f.vendor_id = v_a.vendor_id and f.status not in ('encerrado', 'descartado')  -- 099: todo achado aberto do fornecedor
       and not exists (select 1 from public.remediation_actions r where r.finding_id = f.id);
    if v_missing > 0 then
      raise exception 'Plano de remediação obrigatório: % achado(s) aberto(s) sem ação', v_missing;
    end if;
  end if;

  insert into public.vendor_decisions (vendor_id, assessment_id, snapshot, final_score, grade, computed_verdict,
                                       verdict, is_exception, justification, status, decided_by, rule_version, approval_reasons)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid(), v_snap -> 'config' ->> 'rule_version', v_reasons)
  returning id into v_id;

  if v_reasons = '{}' then
    perform public.decision_activate(v_id);
  end if;
  return v_id;
end;
$function$;

-- 7. Queda de tier: a gravação direta é recusada; o pedido guarda o antes e o depois, e o CISO decide (R3)
create or replace function private.vendors_tier_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.trusted_backend() then
    return new;
  end if;
  if coalesce(new.c_sensitive_at_scale, false) and coalesce(new.t_data_type, 'sensivel') <> 'sensivel'
     and (tg_op = 'INSERT' or new.c_sensitive_at_scale is distinct from old.c_sensitive_at_scale
          or new.t_data_type is distinct from old.t_data_type) then
    raise exception 'Respostas que se contradizem: "Trata dado sensível em escala" pede o dado pessoal "Sensível". Corrija uma das duas';
  end if;
  if tg_op = 'INSERT' or old.tier is null or new.tier is not distinct from old.tier then
    return new;
  end if;
  -- Resposta de integração do fornecedor no portal: sem pedido, e o motivo diz de onde veio.
  if private.op_get('tprm.vendor_integration') = 'on' then
    new.change_reason := 'Resposta de integração do fornecedor no portal';
    return new;
  end if;
  if new.tier is null then
    raise exception 'Queda de tier: responda todas as perguntas da classificação';
  end if;
  if char_length(btrim(coalesce(new.change_reason, ''))) < 10
     or new.change_reason is not distinct from old.change_reason then
    raise exception 'Esta mudança altera o tier: escreva o motivo (mínimo 10 caracteres)'
      using errcode = 'check_violation';
  end if;
  if new.tier > old.tier and private.op_get('app.tier_drop') is distinct from 'on' then
    raise exception 'Queda de tier espera o CISO: envie o pedido com o motivo';
  end if;
  new.change_reason := btrim(new.change_reason);
  return new;
end;
$$;
drop trigger if exists vendors_zz_tier_reason on public.vendors;
create trigger vendors_zz_tier_reason before insert or update on public.vendors
  for each row execute function private.vendors_tier_reason();

-- As respostas que entram no tier, e a marca que as contradiz. Nada além delas passa pelo pedido.
create or replace function private.vendor_tier_fields(p_vendor uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('t_data_type', t_data_type, 't_access_level', t_access_level, 't_business_crit', t_business_crit,
           't_volume', t_volume, 'integration_answer_analyst', integration_answer_analyst,
           'integration_scenarios', to_jsonb(integration_scenarios), 'integration_essential', integration_essential,
           'integration_override_reason', integration_override_reason, 'c_sensitive_at_scale', c_sensitive_at_scale)
    from public.vendors where id = p_vendor;
$$;
revoke all on function private.vendor_tier_fields(uuid) from public, anon, authenticated;

create or replace function private.apply_vendor_tier_fields(p_vendor uuid, p_fields jsonb, p_reason text)
returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tier smallint;
begin
  perform private.op_set('app.tier_drop', 'on', true);
  update public.vendors
     set t_data_type = p_fields ->> 't_data_type', t_access_level = p_fields ->> 't_access_level',
         t_business_crit = p_fields ->> 't_business_crit', t_volume = p_fields ->> 't_volume',
         integration_answer_analyst = p_fields ->> 'integration_answer_analyst',
         integration_scenarios = (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p_fields -> 'integration_scenarios') x),
         integration_essential = (p_fields ->> 'integration_essential')::boolean,
         integration_override_reason = p_fields ->> 'integration_override_reason',
         c_sensitive_at_scale = (p_fields ->> 'c_sensitive_at_scale')::boolean,
         change_reason = p_reason
   where id = p_vendor
  returning tier into v_tier;
  perform private.op_set('app.tier_drop', 'off', true);
  return v_tier;
end;
$$;
revoke all on function private.apply_vendor_tier_fields(uuid, jsonb, text) from public, anon, authenticated;

create or replace function public.request_tier_drop(p_vendor uuid, p_fields jsonb, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_v      public.vendors%rowtype;
  v_before jsonb;
  v_after  jsonb;
  v_to     smallint;
  v_id     uuid;
begin
  if not (public.has_mfa() and public.is_staff()) then
    raise exception 'Queda de tier: só analista ou admin pede, com MFA';
  end if;
  select * into v_v from public.vendors where id = p_vendor for update;
  if v_v.id is null or not public.can_see_vendor(p_vendor) then
    raise exception 'Queda de tier: fornecedor não encontrado';
  end if;
  if not public.reason_ok(v_reason, 10) or char_length(v_reason) > 450 then
    raise exception 'Queda de tier: escreva o motivo (de 10 a 450 caracteres, com duas palavras diferentes)';
  end if;
  if exists (select 1 from public.vendor_tier_requests where vendor_id = p_vendor and status = 'pendente') then
    raise exception 'Queda de tier: já há um pedido esperando o CISO';
  end if;
  v_before := private.vendor_tier_fields(p_vendor);
  -- Só as chaves conhecidas entram; o que não veio fica como está.
  select jsonb_object_agg(k, coalesce(p_fields -> k, v_before -> k)) into v_after from jsonb_object_keys(v_before) k;
  -- Prévia pela mesma regra do banco: grava, lê o tier e desfaz.
  begin
    v_to := private.apply_vendor_tier_fields(p_vendor, v_after, v_reason || ' (prévia do pedido)');
    raise exception using errcode = 'TP100';
  exception when sqlstate 'TP100' then
    null;
  end;
  if v_to is null or v_to <= v_v.tier then
    raise exception 'Queda de tier: esta mudança não reduz o tier; salve pela edição';
  end if;
  insert into public.vendor_tier_requests (vendor_id, from_tier, to_tier, before, after, reason, requested_by)
  values (p_vendor, v_v.tier, v_to, v_before, v_after, v_reason, auth.uid())
  returning id into v_id;
  perform private.notify_approvers(array['ciso'], auth.uid(), p_vendor,
    'Queda de tier para aprovar: ' || private.vendor_name(p_vendor),
    format('De Tier %s para Tier %s. Motivo: %s', v_v.tier, v_to, left(v_reason, 350)),
    '/painel/fornecedores/' || p_vendor || '#queda-de-tier', v_id);
  return v_id;
end;
$$;
revoke all on function public.request_tier_drop(uuid, jsonb, text) from public, anon;
grant execute on function public.request_tier_drop(uuid, jsonb, text) to authenticated;

create or replace function public.decide_tier_drop(p_request uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.vendor_tier_requests%rowtype;
begin
  if not (public.has_mfa() and coalesce(public.app_role() = 'ciso', false)) then
    raise exception 'Queda de tier: só o CISO decide, com MFA';
  end if;
  select * into v_q from public.vendor_tier_requests where id = p_request and status = 'pendente' for update;
  if v_q.id is null then
    raise exception 'Queda de tier: o pedido não existe ou já foi decidido';
  end if;
  if v_q.requested_by = auth.uid() then
    raise exception 'Segregação de funções: quem pediu a queda de tier não a aprova';
  end if;
  if not coalesce(p_approve, false) and not public.reason_ok(p_note, 10) then
    raise exception 'Queda de tier: para recusar, escreva o motivo (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  if coalesce(p_approve, false) then
    perform 1 from public.vendors where id = v_q.vendor_id for update;
    if private.vendor_tier_fields(v_q.vendor_id) is distinct from v_q.before
       or private.apply_vendor_tier_fields(v_q.vendor_id, v_q.after, v_q.reason || ' (queda de tier aprovada pelo CISO)') is distinct from v_q.to_tier then
      raise exception 'Queda de tier: o cadastro mudou depois do pedido; recuse e peça outro';
    end if;
  end if;
  update public.vendor_tier_requests
     set status = case when p_approve then 'aprovado' else 'recusado' end, decided_by = auth.uid(), decided_at = now(),
         decision_note = left(nullif(btrim(p_note), ''), 1000)
   where id = p_request;
end;
$$;
revoke all on function public.decide_tier_drop(uuid, boolean, text) from public, anon;
grant execute on function public.decide_tier_drop(uuid, boolean, text) to authenticated;

create or replace function public.cancel_tier_drop(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_mfa() then
    raise exception 'Queda de tier: a ação pede MFA';
  end if;
  update public.vendor_tier_requests set status = 'cancelado', decided_by = auth.uid(), decided_at = now()
   where id = p_request and status = 'pendente' and requested_by = auth.uid();
  if not found then
    raise exception 'Queda de tier: só quem pediu cancela, enquanto o pedido espera';
  end if;
end;
$$;
revoke all on function public.cancel_tier_drop(uuid) from public, anon;
grant execute on function public.cancel_tier_drop(uuid) to authenticated;

-- 8. Críticos de hoje: decisão e reavaliação em até 12 meses da última decisão (R13). Só antecipa.
update public.vendor_decisions d
   set valid_until = ((coalesce(d.approved_at, d.decided_at) at time zone 'America/Sao_Paulo')::date + interval '12 months')::date
  from public.vendors v
 where v.id = d.vendor_id and v.is_critical and d.status = 'vigente'
   and d.valid_until > ((coalesce(d.approved_at, d.decided_at) at time zone 'America/Sao_Paulo')::date + interval '12 months')::date;
update public.vendors v
   set next_review_at = least(v.next_review_at, d.valid_until)
  from public.vendor_decisions d
 where d.vendor_id = v.id and v.is_critical and d.status = 'vigente' and v.next_review_at > d.valid_until;
update public.vendors v
   set next_review_at = ((coalesce(v.critical_confirmed_at, v.created_at) at time zone 'America/Sao_Paulo')::date + interval '12 months')::date
 where v.is_critical and v.status <> 'encerrado'
   and not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
   and v.next_review_at > ((coalesce(v.critical_confirmed_at, v.created_at) at time zone 'America/Sao_Paulo')::date + interval '12 months')::date;
