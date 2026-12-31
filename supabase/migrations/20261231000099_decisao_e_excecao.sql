-- 099: decisão e exceção (regra R2, aprovada em 30/12/2026).
--
-- Quem assina. Aprovar fornecedor Tier 1 pede a assinatura do CISO; crítico, a do comitê. Vetar vale na
--     hora: é a decisão que protege. O comitê também pode assinar o Tier 1, como já podia aprovar exceção.
-- Exceção. Aprovar com risco aberto acima do limite vira exceção, com validade, mesmo com o risco aceito:
--     o aceite responde pelo risco, e a decisão responde pelo fornecedor.
-- O que quem decide vê. Todos os achados abertos do fornecedor, os riscos acima do limite, as respostas que
--     contradizem o cadastro ou a ROPA e as recusas anteriores. A foto da decisão guarda tudo isso.
-- Plano obrigatório conta todos os achados abertos do fornecedor, não só os da última avaliação.
-- Reavaliação. A data do fornecedor é o fim da decisão: exceção de 6 meses não marca reavaliação em 2 anos.
--
-- Decisões que já valem não mudam. Só a data de reavaliação de quem está em exceção é corrigida.
-- Pode rodar de novo sem efeito colateral.

-- 1. Por que a decisão pede assinatura
alter table public.vendor_decisions add column if not exists approval_reasons text[]
  check (approval_reasons <@ array['veredito', 'risco_acima', 'tier1', 'critico']);
comment on column public.vendor_decisions.approval_reasons is
  '099 (R2): por que a decisão pede a segunda assinatura. Vazio: não pede. Nulo: decisão anterior à regra. Só função grava.';

-- 2. O quadro de quem decide (uma conta só, usada na decisão e na tela)
create or replace function private.vendor_risks_above(p_vendor uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category,
           'residual', r.residual_score, 'limit', r.appetite, 'status', r.status,
           'accepted_until', case when r.acceptance_status = 'aprovado' then r.acceptance_valid_until end)
           order by r.residual_score desc, r.title), '[]')
    from (select k.id, k.title, k.category, k.residual_score, k.status, public.appetite_for(k.category) as appetite,
                 a.status as acceptance_status, a.valid_until as acceptance_valid_until
            from public.vendor_risks k
            left join lateral (select x.status, x.valid_until from public.risk_acceptances x
                                where x.risk_id = k.id and x.status = 'aprovado'
                                order by x.created_at desc limit 1) a on true
           where k.vendor_id = p_vendor and k.status <> 'encerrado') r
   where r.appetite is not null and r.residual_score > r.appetite;
$$;

create or replace function private.vendor_open_findings(p_vendor uuid, p_assessment uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.control_code, 'title', f.title,
           'severity', f.severity, 'is_blocker', f.is_blocker, 'status', f.status, 'due_date', f.due_date,
           'current', f.assessment_id is not distinct from p_assessment,
           'actions', (select count(*) from public.remediation_actions ra where ra.finding_id = f.id))
           order by case f.severity when 'critico' then 1 when 'alto' then 2 when 'medio' then 3 else 4 end, f.due_date, f.title), '[]')
    from public.findings f
   where f.vendor_id = p_vendor and f.status not in ('encerrado', 'descartado');
$$;

-- Só avisa: quem decide confere com o fornecedor ou com o Encarregado. Conta operações, sem dizer quais,
-- porque o dono de risco vê a decisão e pode não ver a ROPA de outra área.
create or replace function private.answer_conflicts(p_assessment uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with a as (select s.id, s.vendor_id, s.questionnaire_id, v.t_data_type
               from public.assessments s join public.vendors v on v.id = s.vendor_id where s.id = p_assessment),
  r as (select count(*) as total, count(*) filter (where p.international_transfer) as fora
          from a join public.processing_activity_vendors l on l.vendor_id = a.vendor_id and l.ended_at is null
          join public.processing_activities p on p.id = l.activity_id and p.status <> 'encerrada'),
  t as (select w.answer, w.gate_answer
          from a join public.questionnaire_items i on i.questionnaire_id = a.questionnaire_id and i.code = 'TP-PRI-03'
          join public.assessment_answers w on w.assessment_id = a.id and w.position = i.position),
  c as (
    select 1 as ord, 'transferencia_ropa_sim' as code, r.fora as n from r, t
     where r.fora > 0 and (t.answer = 'na' or t.gate_answer = 'nao')
    union all
    select 2, 'transferencia_ropa_nao', r.total from r, t
     where r.total > 0 and r.fora = 0 and (t.answer in ('sim', 'parcial') or t.gate_answer = 'sim')
    union all
    select 3, 'sem_dado_pessoal_na_ropa', r.total from r, a where r.total > 0 and a.t_data_type = 'nenhum'
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'activities', c.n) order by c.ord), '[]') from c;
$$;

create or replace function private.decision_refusals(p_assessment uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'verdict', d.verdict, 'at', d.approved_at,
           'name', d.approved_by_name, 'role', d.approved_role, 'note', d.approval_note) order by d.approved_at desc), '[]')
    from public.vendor_decisions d where d.assessment_id = p_assessment and d.status = 'recusada';
$$;
revoke all on function private.vendor_risks_above(uuid) from public, anon, authenticated;
revoke all on function private.vendor_open_findings(uuid, uuid) from public, anon, authenticated;
revoke all on function private.answer_conflicts(uuid) from public, anon, authenticated;
revoke all on function private.decision_refusals(uuid) from public, anon, authenticated;

create or replace function public.decision_context(p_assessment uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_vendor uuid;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver o quadro da decisão';
  end if;
  select vendor_id into v_vendor from public.assessments where id = p_assessment;
  -- Fora do escopo responde como "não encontrado" (como a 050).
  if v_vendor is null or not public.can_see_vendor(v_vendor) then
    return null;
  end if;
  return jsonb_build_object(
    'risks_above', private.vendor_risks_above(v_vendor),
    'findings', private.vendor_open_findings(v_vendor, p_assessment),
    'conflicts', private.answer_conflicts(p_assessment),
    'refusals', private.decision_refusals(p_assessment));
end;
$$;
revoke all on function public.decision_context(uuid) from public, anon;
grant execute on function public.decision_context(uuid) to authenticated;

-- 3. Decidir, assinar e colocar em vigor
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
  if coalesce(v_critical, false) and v_role <> 'committee' then
    raise exception 'Só o comitê assina a decisão de fornecedor crítico';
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

CREATE OR REPLACE FUNCTION public.decision_activate(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid;
  v_tier   smallint;
  v_next   date;
begin
  select d.vendor_id, v.tier into v_vendor, v_tier
    from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
   where d.id = p_id;
  v_next := (now() at time zone 'America/Sao_Paulo')::date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 when 3 then 36 else 12 end);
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

-- 4. Fornecedor que vira crítico: a decisão sem a assinatura do comitê volta para ele, exceção ou não.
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
  end if;
  return null;
end;
$function$;

-- 5. O motivo da assinatura também é registro: só muda quando a decisão volta ao comitê.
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
         and not (old.status = 'vigente' and new.status = 'pendente')) then
    raise exception 'Decisão registrada não muda: a foto, o veredito, a justificativa, o autor e a versão do modelo ficam como foram gravados. Registre uma decisão nova';
  end if;
  return new;
end;
$function$;

-- 6. O aviso diz se é exceção ou assinatura, por quê, e se já houve recusa.
CREATE OR REPLACE FUNCTION private.vendor_decisions_notify_approvers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_critical boolean;
  v_why      text;
  v_refused  int;
begin
  if new.status <> 'pendente' or (tg_op = 'UPDATE' and old.status = 'pendente') then
    return null;
  end if;
  select coalesce(is_critical, false) into v_critical from public.vendors where id = new.vendor_id;
  v_why := (select string_agg(case x when 'veredito' then 'mais brando que o calculado' when 'risco_acima' then 'risco acima do limite'
                                     when 'tier1' then 'Tier 1' when 'critico' then 'fornecedor crítico' end, ', ')
              from unnest(new.approval_reasons) x);
  select count(*) into v_refused from public.vendor_decisions where assessment_id = new.assessment_id and status = 'recusada';
  perform private.notify_approvers(
    case when v_critical then array['committee'] else array['ciso', 'committee'] end,
    new.decided_by, new.vendor_id,
    case when new.is_exception then 'Exceção para aprovar: ' else 'Decisão para assinar: ' end || private.vendor_name(new.vendor_id),
    'Veredito calculado: ' || initcap(replace(coalesce(new.computed_verdict, '-'), '_', ' ')) || '. Pedido: '
      || initcap(replace(coalesce(new.verdict, '-'), '_', ' ')) || coalesce('. Motivo: ' || v_why, '')
      || case when v_refused > 0 then '. Já houve ' || v_refused || case when v_refused = 1 then ' recusa' else ' recusas' end || ' nesta avaliação' else '' end
      || '. A decisão é feita na plataforma, com seu login.',
    '/painel/fornecedores/' || new.vendor_id || '/perfil-risco', new.id);
  return null;
end;
$function$;

-- 7. A ficha diz por que a decisão pediu assinatura
CREATE OR REPLACE FUNCTION public.decision_sheet(p_decision uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_d     public.vendor_decisions%rowtype;
  v_m     public.scorecard_models%rowtype;
  v_sha   text;
  v_prev  jsonb;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver a ficha da decisão';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision;
  -- Fora do escopo responde como "não encontrado" (como a 050).
  if not found or not public.can_see_vendor(v_d.vendor_id) then
    return null;
  end if;
  select * into v_m from public.scorecard_models where status = 'vigente';
  v_sha := public.scorecard_model_sha256(private.scorecard_model_config());
  -- Cálculo de hoje, só como prévia: nunca substitui a foto.
  select jsonb_build_object('final_score', c -> 'final_score', 'grade', c ->> 'grade',
           'computed_verdict', c ->> 'computed_verdict', 'rule_version', c -> 'config' ->> 'rule_version')
    into v_prev
    from (select public.vendor_scorecard(v_d.assessment_id) c) x;
  return jsonb_build_object(
    'decision', jsonb_build_object(
      'id', v_d.id, 'vendor_id', v_d.vendor_id, 'assessment_id', v_d.assessment_id,
      'vendor_name', (select v.name from public.vendors v where v.id = v_d.vendor_id),
      'verdict', v_d.verdict, 'computed_verdict', v_d.computed_verdict, 'is_exception', v_d.is_exception,
      'justification', v_d.justification, 'status', v_d.status,
      'final_score', v_d.final_score, 'grade', v_d.grade,
      'decided_at', v_d.decided_at, 'valid_until', v_d.valid_until,
      'approved_at', v_d.approved_at, 'approval_note', v_d.approval_note, 'approved_role', v_d.approved_role,
      'exception_valid_until', v_d.exception_valid_until, 'approval_reasons', v_d.approval_reasons,
      'rule_version', v_d.rule_version, 'model_version', v_d.model_version,
      'config_sha256', v_d.config_sha256, 'model_hash_ok', v_d.model_hash_ok),
    -- Nome congelado na hora; sem ele (decisão anterior à 066), o nome de hoje, marcado.
    'decided_by', jsonb_build_object(
      'name', coalesce(v_d.decided_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.decided_by)),
      'role', coalesce(v_d.decided_by_role, (select p.role from public.profiles p where p.user_id = v_d.decided_by)),
      'frozen', v_d.decided_by_name is not null),
    'approved_by', case when v_d.approved_by is null then null else jsonb_build_object(
      'name', coalesce(v_d.approved_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.approved_by)),
      'role', v_d.approved_role,
      'frozen', v_d.approved_by_name is not null) end,
    'model_now', jsonb_build_object('version', v_m.version, 'registered_sha256', v_m.config_sha256,
                                    'current_sha256', v_sha, 'matches', v_m.config_sha256 = v_sha),
    -- Modelo alterado: outra versão vigente, ou o modelo de hoje não é o usado na decisão.
    'model_changed', v_d.model_version is not null
                     and (v_d.model_version is distinct from v_m.version or v_d.config_sha256 is distinct from v_sha),
    'snapshot', v_d.snapshot,
    'preview', v_prev);
end;
$function$;

-- 8. Reavaliação marcada para depois do fim da exceção: volta para o fim da exceção.
update public.vendors v set next_review_at = d.valid_until
  from public.vendor_decisions d
 where d.vendor_id = v.id and d.status = 'vigente' and d.is_exception and d.valid_until is not null
   and v.next_review_at > d.valid_until;
