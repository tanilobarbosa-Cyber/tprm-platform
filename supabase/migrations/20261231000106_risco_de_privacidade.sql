-- 106: risco de privacidade com prazo, dono avisado e ação (itens 23, 24, 29, 35 e 46; R7 e parte da R15).
-- O risco aparece no fornecedor ligado à operação e na decisão sobre ele, só como aviso (Tanilo, 30/12/2026).
-- Pode rodar mais de uma vez.

-- 1. Ação de risco sem fornecedor: só da equipe, e só quem vê o risco vê a ação.
alter table public.remediation_actions alter column vendor_id drop not null;
alter table public.remediation_actions add column if not exists screening_id uuid references public.ripd_screenings(id) on delete restrict;
create index if not exists remediation_actions_screening_idx on public.remediation_actions (screening_id) where screening_id is not null;
alter table public.remediation_actions drop constraint if exists remediation_actions_vendor_or_risk;
alter table public.remediation_actions add constraint remediation_actions_vendor_or_risk check (
  vendor_id is not null or (risk_id is not null and finding_id is null and owner_party = 'interno' and not visible_to_vendor));
drop policy if exists remediation_actions_select_scoped on public.remediation_actions;
create policy remediation_actions_select_scoped on public.remediation_actions for select to authenticated using (
  (select public.sees_all_vendors())
  or (vendor_id is not null and public.can_see_vendor(vendor_id))
  or (vendor_id is null and public.can_see_risk(risk_id))
  or (owner_id = (select auth.uid()) and (select public.is_member())));

-- 2. Aviso novo no sino.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada',
  'veto_fornecedor', 'aceite_recusado', 'decisao_recusada', 'ripd_devolvida', 'ripd_respondida', 'risco_novo'));

-- 3. Apoio.
-- R7: 15, 30, 90 ou 180 dias, os mesmos prazos dos achados (Configurações), pelo nível do risco.
create or replace function private.risk_due(p_score integer) returns date
language sql stable security definer set search_path to '' as $function$
  select (now() at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(public.risk_level(p_score))::int;
$function$;
create or replace function private.action_link(p_vendor uuid, p_risk uuid) returns text
language sql immutable set search_path to '' as $function$
  select case when p_vendor is null then '/painel/riscos/' || p_risk || '#plano' else '/painel/fornecedores/' || p_vendor || '#plano' end;
$function$;
-- Riscos abertos das operações em que o fornecedor participa. Vai para a foto da decisão, que o dono de negócio
-- lê: leva o código da operação, e não o nome nem o título do risco.
create or replace function private.vendor_privacy_risks(p_vendor uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'activity', q.activity, 'category', q.category, 'residual', q.residual_score,
           'limit', q.lim, 'above', coalesce(q.residual_score > q.lim, false), 'status', q.status, 'due', q.due_date,
           'accepted_until', q.accepted_until) order by q.residual_score desc, q.activity), '[]')
    from (select r.id, string_agg(distinct p.code, ', ') as activity, r.category, r.residual_score, public.appetite_for(r.category) as lim,
                 r.status, r.due_date,
                 (select max(a.valid_until) from public.risk_acceptances a where a.risk_id = r.id and a.status = 'aprovado') as accepted_until
            from public.vendor_risks r
            join public.ripd_screenings s on s.risk_id = r.id
            join public.processing_activities p on p.id = s.activity_id
            join public.processing_activity_vendors l on l.activity_id = p.id and l.vendor_id = p_vendor and l.ended_at is null
           where r.status <> 'encerrado'
           group by r.id) q;
$function$;
create or replace function public.vendor_privacy_risks(p_vendor uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select case when public.can_see_vendor(p_vendor) then private.vendor_privacy_risks(p_vendor) else '[]'::jsonb end;
$function$;
revoke all on function private.risk_due(integer), private.action_link(uuid, uuid), private.vendor_privacy_risks(uuid) from public, anon, authenticated;
revoke all on function public.vendor_privacy_risks(uuid) from public, anon;
grant execute on function public.vendor_privacy_risks(uuid) to authenticated;

-- 4. Ações: guarda, avisos e condição do aceite.
CREATE OR REPLACE FUNCTION public.remediation_actions_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid       uuid := auth.uid();
  v_f_vendor  uuid;
  v_f_due     date;
  v_f_status  text;
  v_r_vendor  uuid;
  v_r_due     date;
  v_r_status  text;
  v_today     date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if tg_op = 'INSERT' then
    if new.finding_id is not null then
      select vendor_id, due_date, status into v_f_vendor, v_f_due, v_f_status from public.findings where id = new.finding_id;
      if v_f_status in ('encerrado', 'descartado') then
        raise exception 'Achado já encerrado não recebe nova ação';
      end if;
    end if;
    if new.risk_id is not null then
      select vendor_id, due_date, status into v_r_vendor, v_r_due, v_r_status from public.vendor_risks where id = new.risk_id;
      if v_r_status = 'encerrado' then  -- 097 (R1)
        raise exception 'Risco encerrado não recebe nova ação';
      end if;
    end if;
    if v_f_vendor is not null and v_r_vendor is not null and v_f_vendor <> v_r_vendor then
      raise exception 'Achado e risco da ação precisam ser do mesmo fornecedor';
    end if;
    new.vendor_id := coalesce(v_f_vendor, v_r_vendor);
    if new.vendor_id is null then
      if v_r_status is null then
        raise exception 'Ação precisa de um achado ou risco existente';
      end if;
      -- 106 (R15): risco sem fornecedor (ex.: privacidade) recebe só ação da equipe, com dono.
      if new.owner_party <> 'interno' then
        raise exception 'Risco sem fornecedor recebe só ação interna';
      end if;
      new.owner_id := coalesce(new.owner_id, (select r.risk_owner_id from public.vendor_risks r where r.id = new.risk_id));
      if new.owner_id is null then
        raise exception 'Escolha a pessoa responsável pela ação';
      end if;
    end if;
    new.due_date := coalesce(new.due_date, v_f_due, v_r_due);
    if new.due_date is null then
      raise exception 'Informe o prazo da ação';
    end if;
    -- 103 (R15): só o fluxo do aceite liga a ação a um aceite. A condição que já venceu nasce vencida, sem travar a assinatura.
    if coalesce(private.op_get('app.acceptance_condition'), 'off') <> 'on' then
      new.acceptance_id := null;
    end if;
    if coalesce(private.op_get('app.ripd_condition'), 'off') <> 'on' then  -- 106: só a conclusão da triagem liga
      new.screening_id := null;
    end if;
    if not private.trusted_backend() and new.due_date < v_today and new.acceptance_id is null then
      raise exception 'Prazo da ação não pode estar no passado';
    end if;
    if v_f_due is not null and new.due_date > v_f_due then
      raise exception 'Prazo da ação não pode passar do prazo (SLA) do achado: %', to_char(v_f_due, 'DD/MM/YYYY');
    end if;
    new.status := 'aberta';
    new.created_by := coalesce(v_uid, new.created_by);
    new.submitted_by := null; new.submitted_at := null;
    new.validated_by := null; new.validated_at := null;
    return new;
  end if;

  -- Never change after creation.
  new.vendor_id  := old.vendor_id;
  new.finding_id := old.finding_id;
  new.risk_id    := old.risk_id;
  new.acceptance_id := old.acceptance_id;  -- 103
  new.screening_id := old.screening_id;  -- 106
  new.due_date   := old.due_date;
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if private.trusted_backend() then
    return new; -- SQL Editor (trusted admin path, still audited)
  end if;

  if not public.is_staff()
     and (new.owner_id is distinct from old.owner_id
          or new.title is distinct from old.title
          or new.validation_note is distinct from old.validation_note) then
    raise exception 'Só analista ou admin muda responsável, título ou parecer da ação';
  end if;

  -- 096: o que foi enviado para validação é o que será validado, e o que foi validado não muda.
  if new.evidence_note is distinct from old.evidence_note
     and old.status in ('aguardando_validacao', 'concluida', 'cancelada') then
    raise exception 'A evidência enviada não muda; para corrigir, a ação precisa ser devolvida e reenviada';
  end if;
  if (new.validation_note is distinct from old.validation_note
      or new.validation_checklist is distinct from old.validation_checklist)
     and new.status is not distinct from old.status
     and old.status in ('aguardando_validacao', 'concluida', 'cancelada') then
    raise exception 'O parecer da ação só é registrado ao validar, devolver ou cancelar';
  end if;
  if old.status in ('concluida', 'cancelada')
     and (new.title is distinct from old.title or new.owner_id is distinct from old.owner_id) then
    raise exception 'Ação concluída ou cancelada não muda mais; crie outra ação';
  end if;

  if new.status is distinct from old.status then
    if old.status in ('concluida', 'cancelada') then
      raise exception 'Ação concluída ou cancelada não muda mais; crie outra ação';
    elsif new.status = 'em_andamento' and old.status = 'aberta' then
      null;
    elsif new.status = 'aguardando_validacao' and old.status in ('aberta', 'em_andamento') then
      if coalesce(char_length(btrim(new.evidence_note)), 0) < 10 then
        raise exception 'Descreva a evidência da correção (mínimo 10 caracteres)';
      end if;
      new.submitted_by := v_uid;
      new.submitted_at := now();
    elsif new.status = 'concluida' and old.status = 'aguardando_validacao' then
      if not public.is_staff() then
        raise exception 'Só analista ou admin valida a ação';
      end if;
      if v_uid = old.submitted_by or v_uid = old.owner_id then
        raise exception 'Segregação de funções: quem enviou a evidência ou é dono da ação não pode validá-la';
      end if;
      new.validated_by := v_uid;
      new.validated_at := now();
    elsif new.status = 'em_andamento' and old.status = 'aguardando_validacao' then
      if not public.is_staff() or v_uid = old.submitted_by then
        raise exception 'Segregação de funções: só outro analista devolve a ação';
      end if;
      if coalesce(char_length(btrim(new.validation_note)), 0) < 10
         or new.validation_note is not distinct from old.validation_note then
        raise exception 'Informe o motivo da devolução (mínimo 10 caracteres)';
      end if;
    elsif new.status = 'cancelada' then
      if not public.is_staff() then
        raise exception 'Só analista ou admin cancela a ação';
      end if;
      if coalesce(char_length(btrim(new.validation_note)), 0) < 10
         or new.validation_note is not distinct from old.validation_note then
        raise exception 'Informe o motivo do cancelamento (mínimo 10 caracteres)';
      end if;
    else
      raise exception 'Mudança de status da ação não permitida';
    end if;
  end if;

  if new.status = old.status then
    new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
    new.validated_by := old.validated_by; new.validated_at := old.validated_at;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_due text := to_char(new.due_date, 'DD/MM/YYYY');
begin
  if new.visible_to_vendor and (tg_op = 'INSERT' or not old.visible_to_vendor) and new.status in ('aberta', 'em_andamento') then
    perform public.notify_vendor(new.vendor_id, 'acao_nova', 'Nova ação: ' || new.title, 'Prazo ' || v_due || '. Envie a evidência da correção pelo portal.', new.id);
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.visible_to_vendor and old.status = 'aguardando_validacao' and new.status = 'em_andamento' then
      perform public.notify_vendor(new.vendor_id, 'acao_devolvida', 'Ação devolvida: ' || new.title,
                                   coalesce('Motivo: ' || new.validation_note, 'Veja a observação do analista.'), new.id);
    elsif new.visible_to_vendor and new.status = 'concluida' then
      perform public.notify_vendor(new.vendor_id, 'acao_validada', 'Evidência validada: ' || new.title, 'Obrigado! Nada mais a fazer nesta ação.', new.id);
    elsif new.status = 'em_andamento' and old.status = 'aguardando_validacao' then
      -- 106: a ação interna devolvida avisa quem enviou.
      perform public.notify_user(old.submitted_by, new.vendor_id, 'acao_devolvida', 'Ação devolvida: ' || new.title,
                                 'Motivo: ' || new.validation_note, private.action_link(new.vendor_id, new.risk_id), new.id);
    elsif new.status = 'aguardando_validacao' and new.vendor_id is null then
      -- 106: sem fornecedor, quem criou pode ser o Encarregado, que não valida. Avisa os analistas, menos quem enviou e o dono.
      perform public.notify_user(p.user_id, null, 'evidencia_recebida', 'Evidência para validar: ' || new.title,
                                 'Enviada internamente.', private.action_link(null, new.risk_id), new.id)
         from public.profiles p
        where p.role = 'analyst' and p.is_active and p.user_id is distinct from new.submitted_by and p.user_id is distinct from new.owner_id;
    elsif new.status = 'aguardando_validacao' then
      -- 103: ação de condição nasce na assinatura; quem valida é quem pediu o aceite.
      perform public.notify_user(coalesce((select x.requested_by from public.risk_acceptances x where x.id = new.acceptance_id), new.created_by), new.vendor_id, 'evidencia_recebida', 'Evidência para validar: ' || new.title,
                                 'Enviada ' || case when new.submitted_via = 'portal' then 'pelo fornecedor' else 'internamente' end || '.',
                                 '/painel/fornecedores/' || new.vendor_id || '#plano', new.id);
    end if;
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.acceptance_conditions_to_actions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r public.vendor_risks%rowtype;
begin
  if new.status <> 'aprovado' or old.status = 'aprovado' then
    return null;
  end if;
  select * into v_r from public.vendor_risks where id = new.risk_id;
  perform private.op_set('app.acceptance_condition', 'on', true);
  insert into public.remediation_actions (risk_id, acceptance_id, title, owner_party, owner_id, due_date)
  select v_r.id, new.id, 'Condição do aceite: ' || btrim(c.condition), 'interno', v_r.risk_owner_id, c.condition_due
    from (select condition, condition_due, decided_at as at from public.acceptance_approvals where acceptance_id = new.id
          union all
          select condition, condition_due, created_at from public.acceptance_opinions where acceptance_id = new.id) c
   where c.condition is not null
   order by c.at;
  perform private.op_set('app.acceptance_condition', 'off', true);
  return null;
end;
$function$;

-- 5. Conclusão da triagem.
CREATE OR REPLACE FUNCTION public.conclude_ripd_screening(p_id uuid, p_opinion text, p_likelihood integer, p_impact integer, p_criteria jsonb, p_seen timestamp with time zone, p_condition text DEFAULT NULL::text, p_condition_due date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s public.ripd_screenings%rowtype;
  v_owner uuid;
  v_risk uuid;
  v_linked boolean := false;
  v_k text;
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() = 'dpo', false) then
    raise exception 'RIPD: só o Encarregado (com MFA) conclui a triagem';
  end if;
  select * into v_s from public.ripd_screenings where id = p_id for update;
  if v_s.id is null then
    raise exception 'RIPD: triagem não encontrada';
  end if;
  if v_s.status <> 'rascunho' then
    raise exception 'RIPD: esta triagem já foi concluída';
  end if;
  if coalesce(char_length(btrim(p_opinion)), 0) < 20 then
    raise exception 'RIPD: escreva o parecer do Encarregado (mínimo 20 caracteres)';
  end if;
  foreach v_k in array array['g_large_scale', 'g_significant_effect', 's_new_technology', 's_public_monitoring',
                             's_automated_decision', 's_sensitive_or_vulnerable'] loop
    if jsonb_typeof(p_criteria -> v_k) is distinct from 'boolean' then
      raise exception 'RIPD: faltam os critérios da tela; recarregue a página e confira';
    end if;
  end loop;
  if char_length(btrim(coalesce(p_criteria ->> 'justification', ''))) not between 20 and 3000 then
    raise exception 'RIPD: escreva a justificativa, entre 20 e 3000 caracteres';
  end if;
  if p_seen is distinct from v_s.updated_at then
    raise exception 'RIPD: a triagem mudou depois que você abriu a página; confira os critérios e conclua de novo';
  end if;
  p_condition := nullif(btrim(p_condition), '');
  if (p_condition is not null or p_condition_due is not null)
     and (not public.reason_ok(p_condition, 10) or char_length(p_condition) > 180
          or p_condition_due is null or p_condition_due < (now() at time zone 'America/Sao_Paulo')::date) then
    raise exception 'RIPD: a condição precisa de texto (10 a 180 caracteres) e de prazo a partir de hoje';
  end if;

  -- Grava o que a tela mostra e só então lê o resultado, calculado pelo banco.
  update public.ripd_screenings
     set g_large_scale = (p_criteria ->> 'g_large_scale')::boolean,
         g_significant_effect = (p_criteria ->> 'g_significant_effect')::boolean,
         s_new_technology = (p_criteria ->> 's_new_technology')::boolean,
         s_public_monitoring = (p_criteria ->> 's_public_monitoring')::boolean,
         s_automated_decision = (p_criteria ->> 's_automated_decision')::boolean,
         s_sensitive_or_vulnerable = (p_criteria ->> 's_sensitive_or_vulnerable')::boolean,
         justification = btrim(p_criteria ->> 'justification')
   where id = p_id
  returning * into v_s;

  if v_s.result = 'alto_risco' then
    -- Item 47: a operação já tem risco aberto por outra triagem? Usa o mesmo, sem mexer na nota.
    select r.id into v_risk
      from public.ripd_screenings s join public.vendor_risks r on r.id = s.risk_id
     where s.activity_id = v_s.activity_id and r.status <> 'encerrado'
     order by s.concluded_at desc limit 1;
    v_linked := v_risk is not null;
    -- 106: risco antigo, ainda sem prazo, ganha o prazo agora (R7).
    update public.vendor_risks r set due_date = private.risk_due(r.residual_score) where r.id = v_risk and r.due_date is null;
  end if;
  if v_s.result = 'alto_risco' and not v_linked then
    if p_likelihood is null or p_impact is null or p_likelihood not between 1 and 5 or p_impact not between 1 and 5 then
      raise exception 'RIPD: informe probabilidade e impacto (1 a 5) do risco que será aberto';
    end if;
    select a.manager_id into v_owner from public.business_areas a where a.id = v_s.area_id;
    if v_owner is null then
      raise exception 'RIPD: a área da operação não tem gestor; defina o gestor em Áreas e pessoas antes de concluir';
    end if;
    perform private.op_set('app.risk_origin', 'on', true);
    insert into public.vendor_risks
      (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
       due_date, source, source_ref, risk_owner_id, is_demo, created_by)
    values
      (null, left('Privacidade: tratamento de alto risco sem RIPD (' || v_s.activity_code || ' ' || v_s.activity_name || ')', 200),
       'privacidade', p_likelihood, p_impact, p_likelihood, p_impact,
       private.risk_due(p_likelihood * p_impact),  -- 106 (R7); controle em branco: não há controle descrito
       'privacidade', v_s.code, v_owner, false, auth.uid())
    returning id into v_risk;
    perform private.op_set('app.risk_origin', 'off', true);
  end if;

  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk, condition = p_condition, condition_due = p_condition_due
   where id = p_id;
  -- Item 65: a triagem que valia até agora aponta para esta.
  update public.ripd_screenings set superseded_by = p_id
   where activity_id = v_s.activity_id and status = 'concluida' and superseded_by is null and id <> p_id;
  perform private.op_set('app.ripd_conclude', 'off', true);
  update public.notifications set read_at = now()
   where ref_id = p_id and kind in ('ripd_devolvida', 'ripd_respondida') and read_at is null;
  -- 106 (R15 e item 46): a condição vira ação do dono do risco, e o dono é avisado.
  if v_risk is not null then
    if p_condition is not null then
      perform private.op_set('app.ripd_condition', 'on', true);
      insert into public.remediation_actions (risk_id, screening_id, title, owner_party, owner_id, due_date)
      select r.id, p_id, 'Condição do RIPD: ' || p_condition, 'interno', r.risk_owner_id, p_condition_due
        from public.vendor_risks r where r.id = v_risk;
      perform private.op_set('app.ripd_condition', 'off', true);
    end if;
    if not v_linked or p_condition is not null then
      perform public.notify_user(r.risk_owner_id, null, 'risco_novo',
                case when v_linked then 'Condição nova em um risco seu: ' else 'Risco novo em seu nome: ' end || r.title,
                case when r.due_date is not null then 'Prazo do risco: ' || to_char(r.due_date, 'DD/MM/YYYY') || '. ' else '' end
                  || case when p_condition is not null then 'O parecer do Encarregado traz uma condição, até ' || to_char(p_condition_due, 'DD/MM/YYYY') || '.' else 'Veja o parecer do Encarregado.' end,
                '/painel/riscos/' || r.id, r.id)
         from public.vendor_risks r where r.id = v_risk and r.risk_owner_id is distinct from auth.uid();
    end if;
  end if;
  return jsonb_build_object('risk_id', v_risk, 'linked', v_linked);
end;
$function$;

-- 6. Decisão e indicador RISK-02.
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
  -- 106 (item 35): sem o papel no tratamento, não dá para saber que obrigações da LGPD valem para o fornecedor.
  if p_verdict <> 'vetado' and exists (select 1 from public.vendors v where v.id = v_a.vendor_id
       and v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null) then
    raise exception 'Papel no tratamento não definido: defina na aba Privacidade da ficha antes da decisão (ou registre vetado)';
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
    'previous_refusals', private.decision_refusals(p_assessment),
    'validity', private.decision_validity(v_a.vendor_id),  -- 101
    'exit_gaps', private.vendor_exit_gaps(v_a.vendor_id),
    'privacy_risks', private.vendor_privacy_risks(v_a.vendor_id));  -- 106: avisa, não muda a alçada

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

CREATE OR REPLACE FUNCTION public.decision_context(p_assessment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'refusals', private.decision_refusals(p_assessment),
    -- 101: datas que limitam a validade e a condição do limite de concentração.
    'validity', private.decision_validity(v_vendor),
    'exit_gaps', private.vendor_exit_gaps(v_vendor),
    -- 106: risco de privacidade das operações em que o fornecedor participa, e papel no tratamento por definir.
    'privacy_risks', private.vendor_privacy_risks(v_vendor),
    'role_missing', exists (select 1 from public.vendors v where v.id = v_vendor
                             and v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null));
end;
$function$;

CREATE OR REPLACE FUNCTION public._tprm_risk_indicator_values_base(p_scoped boolean, p_area uuid DEFAULT NULL::uuid)
 RETURNS TABLE(code text, value numeric, denominator numeric, critical_value numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ven as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
       and (p_area is null or v.area_id = p_area)
  ),
  -- Com p_area (foto por área, 048): fornecedor, achado, ação e decisão pela área do fornecedor;
  -- risco por public._risk_area_id(); área pela própria área.
  in_area as (select v.id from public.vendors v where p_area is null or v.area_id = p_area),
  risks as (
    select r.* from public.vendor_risks r
     where (not p_scoped or public.can_see_risk(r.id))
       and (p_area is null or public._risk_area_id(r.id) = p_area)
  ),
  open_risks as (select r.* from risks r where r.status in ('aberto', 'em_tratamento')),
  -- Apetite vigente mais recente de cada categoria (categoria sem apetite fica fora, como na 025).
  appetite as (
    select distinct on (a.category) a.category, a.max_residual
      from public.risk_appetite a
     where a.status = 'vigente'
     order by a.category, a.decided_at desc nulls last
  ),
  over_appetite as (
    select r.id, r.vendor_id, r.residual_score
      from open_risks r join appetite ap on ap.category = r.category
     where r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado'
                          and ac.valid_until >= (select d from today))
  ),
  crit as (select v.* from ven v where v.is_critical or v.tier = 1),
  offb as (
    select v.id,
           coalesce((select max(l.at) from public.audit_log l
                      where l.entity = 'vendors' and l.entity_id = v.id::text
                        and l.after ->> 'status' = 'em_offboarding'
                        and l.before ->> 'status' is distinct from 'em_offboarding'),
                    v.updated_at) as since
      from ven v
     where v.status = 'em_offboarding'
       and exists (select 1 from public.vendor_risks r
                    where r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento'))
  ),
  decisions as (
    select extract(epoch from (d.decided_at - a.created_at)) / 86400.0 as days
      from public.vendor_decisions d
      join public.assessments a on a.id = d.assessment_id
     where d.decided_at >= now() - interval '90 days'
       and (not p_scoped or public.can_see_vendor(d.vendor_id))
       and d.vendor_id in (select id from in_area)
  ),
  actions as (
    select ra.* from public.remediation_actions ra
     where ra.status = 'concluida' and ra.due_date is not null
       and ra.validated_at >= now() - interval '90 days'
       and (not p_scoped
            or (ra.risk_id is not null and public.can_see_risk(ra.risk_id))
            or (ra.risk_id is null and public.can_see_vendor(ra.vendor_id)))
       and case when ra.vendor_id is not null then ra.vendor_id in (select id from in_area)
                else p_area is null or public._risk_area_id(ra.risk_id) = p_area end  -- 106: ação de risco sem fornecedor
  ),
  areas as (
    select a.id, a.name,
           exists (select 1 from public.processing_activities pa
                    where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao')
                      and (pa.has_sensitive or pa.has_children))
           or exists (select 1 from public.ripd_screenings s
                       where s.area_id = a.id and s.status = 'rascunho') as sensitive
      from public.business_areas a
     where (a.manager_id is null
            or not exists (select 1 from public.profiles p where p.user_id = a.manager_id and p.is_active))
       and (exists (select 1 from public.processing_activities pa
                     where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao'))
            or exists (select 1 from public.vendors v where v.area_id = a.id and v.status <> 'encerrado')
            or exists (select 1 from public.ripd_screenings s where s.area_id = a.id and s.status = 'rascunho'))
       and (not p_scoped or public.in_my_areas(a.id))
       and (p_area is null or a.id = p_area)
  )
  -- TPRM-01: crítico ou Tier 1 com decisão vigente (percentual em dia; crítico = os que faltam)
  select 'TPRM-01',
         count(*) filter (where exists (select 1 from public.vendor_decisions vd
                                         where vd.vendor_id = c.id and vd.status = 'vigente'))::numeric,
         count(*)::numeric,
         count(*) filter (where not exists (select 1 from public.vendor_decisions vd
                                             where vd.vendor_id = c.id and vd.status = 'vigente'))::numeric
    from crit c
  union all
  -- TPRM-02: ativo com reavaliação em dia; crítico = Tier 1 ou crítico com reavaliação vencida
  select 'TPRM-02',
         count(*) filter (where v.next_review_at >= (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where v.next_review_at < (select d from today) and (v.is_critical or v.tier = 1))::numeric
    from ven v
   where v.status = 'ativo' and v.next_review_at is not null
  union all
  -- TPRM-03: fornecedor com pelo menos um risco acima do apetite, sem aceite válido
  select 'TPRM-03', n, null::numeric, n
    from (select count(distinct o.vendor_id)::numeric as n
            from over_appetite o join ven v on v.id = o.vendor_id) q
  union all
  -- TPRM-04: crítico sem dono do negócio elegível (dono de risco ativo)
  select 'TPRM-04', n, null::numeric, n
    from (select count(*)::numeric as n from ven v
           where v.is_critical
             and (v.business_owner_id is null or not public.is_eligible_owner(v.business_owner_id))) q
  union all
  -- TPRM-05: crítico sem alternativa (ou difícil de trocar) e sem plano de saída
  select 'TPRM-05', n, null::numeric, n
    from (select count(*)::numeric as n from ven v
           where v.is_critical and (v.c_no_alternative or v.c_hard_to_replace)
             and coalesce(btrim(v.exit_plan), '') = '') q
  union all
  -- TPRM-06: achados críticos e altos vencidos ÷ achados abertos; crítico = severidade crítica
  select 'TPRM-06',
         count(*) filter (where f.severity in ('critico', 'alto') and f.due_date < (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where f.severity = 'critico' and f.due_date < (select d from today))::numeric
    from public.findings f
   where f.status in ('aberto', 'em_tratamento')
     and (not p_scoped or public.can_see_vendor(f.vendor_id))
     and f.vendor_id in (select id from in_area)
  union all
  -- TPRM-07: em offboarding com risco aberto; crítico = há mais de 30 dias (data da audit_log)
  select 'TPRM-07', count(*)::numeric, null::numeric,
         count(*) filter (where o.since < now() - interval '30 days')::numeric
    from offb o
  union all
  -- TPRM-08 (sentinela): encerrado com risco aberto. Olha todos os fornecedores, não só os vivos.
  select 'TPRM-08', n, null::numeric, n
    from (select count(*)::numeric as n from public.vendors v
           where v.status = 'encerrado'
             and exists (select 1 from public.vendor_risks r
                          where r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento'))
             and (not p_scoped or public.can_see_vendor(v.id))
             and v.id in (select id from in_area)) q
  union all
  -- TPRM-09: exceção vencida sem decisão mais nova para o mesmo fornecedor
  select 'TPRM-09', n, null::numeric, n
    from (select count(*)::numeric as n from public.vendor_decisions vd
           where vd.is_exception
             and (vd.status = 'vencida' or (vd.status = 'vigente' and vd.exception_valid_until < (select d from today)))
             and not exists (select 1 from public.vendor_decisions d2
                              where d2.vendor_id = vd.vendor_id and d2.id <> vd.id
                                and d2.decided_at > vd.decided_at and d2.status in ('vigente', 'pendente'))
             and (not p_scoped or public.can_see_vendor(vd.vendor_id))
             and vd.vendor_id in (select id from in_area)) q
  union all
  -- TPRM-10: mediana, em dias, da criação da avaliação até a decisão (últimos 90 dias)
  select 'TPRM-10', round((percentile_cont(0.5) within group (order by x.days))::numeric, 1),
         count(*)::numeric, null::numeric
    from decisions x
  union all
  -- RISK-01: alto ou crítico (inerente >= 10) com revisão em dia; crítico = inerente >= 20 vencido
  select 'RISK-01',
         count(*) filter (where r.next_review_at >= (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where r.inherent_score >= 20
                            and (r.next_review_at is null or r.next_review_at < (select d from today)))::numeric
    from open_risks r
   where r.inherent_score >= 10
  union all
  -- RISK-02: ações concluídas nos últimos 90 dias validadas até o prazo
  select 'RISK-02',
         count(*) filter (where (a.validated_at at time zone 'America/Sao_Paulo')::date <= a.due_date)::numeric,
         count(*)::numeric, null::numeric
    from actions a
  union all
  -- RISK-03: risco aberto acima do apetite da categoria, sem aceite válido
  select 'RISK-03', n, null::numeric, n
    from (select case when not exists (select 1 from appetite) then null
                      else (select count(*) from over_appetite)::numeric end as n) q
  union all
  -- RISK-04 (aproximação): aberto há 30 dias, nunca revisado, sem alvo e residual = inerente
  select 'RISK-04', count(*)::numeric, null::numeric, null::numeric
    from open_risks r
   where r.created_at < now() - interval '30 days'
     and r.last_reviewed_at is null and r.target_score is null
     and r.residual_score is not distinct from r.inherent_score
  union all
  -- RISK-05: aberto sem dono elegível
  select 'RISK-05', n, null::numeric, n
    from (select count(*)::numeric as n from open_risks r
           where r.risk_owner_id is null or not public.is_eligible_owner(r.risk_owner_id)) q
  union all
  -- RISK-06 (sentinela): aceite aprovado sem todas as assinaturas da alçada, ou autoaprovado
  select 'RISK-06', n, null::numeric, n
    from (select count(*)::numeric as n from public.risk_acceptances ac
           where ac.status = 'aprovado'
             and (exists (select 1 from unnest(ac.required_levels) lv(level)
                           where not exists (select 1 from public.acceptance_approvals ap
                                              where ap.acceptance_id = ac.id and ap.level = lv.level
                                                and ap.decision = 'aprovado'))
                  or exists (select 1 from public.acceptance_approvals ap
                              where ap.acceptance_id = ac.id and ap.approver_id = ac.requested_by))
             and (not p_scoped or public.can_see_risk(ac.risk_id))
             and (p_area is null or public._risk_area_id(ac.risk_id) = p_area)) q
  union all
  -- RISK-07: fonte ainda não existe (vínculo risco x controle e teste de controle)
  select 'RISK-07', null::numeric, null::numeric, null::numeric
  union all
  -- RISK-08 (aproximação): alto ou crítico sem controle descrito e residual = inerente
  select 'RISK-08', count(*)::numeric, null::numeric,
         count(*) filter (where r.inherent_score >= 20)::numeric
    from open_risks r
   where r.inherent_score >= 10 and coalesce(btrim(r.existing_controls), '') = ''
     and r.residual_score is not distinct from r.inherent_score
  union all
  -- RISK-09: risco ainda "aceito" sem aceite aprovado válido hoje (a rotina diária não rodou)
  select 'RISK-09', n, null::numeric, n
    from (select count(*)::numeric as n from risks r
           where r.status = 'aceito'
             and not exists (select 1 from public.risk_acceptances ac
                              where ac.risk_id = r.id and ac.status = 'aprovado'
                                and ac.valid_until >= (select d from today))) q
  union all
  -- RISK-10: área com operação, fornecedor ou triagem e sem gestor ativo; crítico = sensível
  select 'RISK-10', count(*)::numeric, null::numeric, count(*) filter (where a.sensitive)::numeric
    from areas a;
$function$;

-- 7. O que já existe: risco de privacidade aberto e sem prazo ganha prazo a partir de hoje, e o texto automático sai
-- do campo de controles, porque não descreve controle nenhum (RISK-08).
update public.vendor_risks set due_date = private.risk_due(residual_score)
 where source = 'privacidade' and due_date is null and status in ('aberto', 'em_tratamento');
update public.vendor_risks set existing_controls = null
 where source = 'privacidade' and status <> 'encerrado'
   and existing_controls = 'Residual igual ao inerente até o RIPD ser elaborado e as medidas aplicadas.';
