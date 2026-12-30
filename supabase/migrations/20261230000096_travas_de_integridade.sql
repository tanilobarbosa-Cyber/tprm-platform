-- 096: travas de integridade no banco (teste interno de segurança de 30/12/2026).
--
-- As telas já trabalhavam assim; o banco passa a recusar o mesmo desvio quando a chamada vem direto pela API.
-- 1. Origem do risco: só o próprio banco liga um risco a um controle obrigatório ou a uma triagem de RIPD.
-- 2. Marca de demonstração: definida no cadastro, não muda depois. Fornecedor real não é apagado.
-- 3. Limpar demonstração: funciona com decisão, prova e questionário, e só toca no que é da demonstração.
-- 4. Prova e parecer da ação: congelados depois do envio, da conclusão e do cancelamento.
-- 5. Pedido de aceite: nasce sem nota de decisão nem dados de encerramento.
-- 6. Complemento de questionário: lido só por quem vê o fornecedor.
-- 7. Decisão vigente: só responde para quem vê o fornecedor.
-- Pode rodar de novo sem efeito colateral. Nenhum dado é alterado.

-- 1. Origem do risco
CREATE OR REPLACE FUNCTION public.vendor_risks_core_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor_demo boolean;
begin
  if tg_op = 'UPDATE' then
    if new.source is distinct from old.source or new.source_ref is distinct from old.source_ref then
      raise exception 'A origem do risco não muda depois do registro';
    end if;
    if new.vendor_id is distinct from old.vendor_id then
      raise exception 'O fornecedor do risco não muda depois do registro';
    end if;
  end if;

  -- 096: a origem (controle obrigatório, triagem de RIPD) decide regra de negócio; só função do banco a define.
  if tg_op = 'INSERT' and not private.trusted_backend()
     and coalesce(private.op_get('app.risk_origin'), 'off') <> 'on'
     and (new.source not in ('tprm', 'manual') or new.source_ref is not null) then
    raise exception 'A origem do risco é definida pelo sistema, não por quem registra';
  end if;

  if new.vendor_id is not null then
    select is_demo into v_vendor_demo from public.vendors where id = new.vendor_id;
    new.is_demo := coalesce(v_vendor_demo, false);
  elsif tg_op = 'INSERT' then
    -- Vendor-less demo risk: only the SQL Editor (seed) or an admin.
    if new.is_demo and not private.trusted_backend() and not public.is_admin() then
      raise exception 'Só admin marca risco sem fornecedor como demonstração';
    end if;
    -- No vendor means no business owner to inherit: owner is mandatory.
    if new.risk_owner_id is null and not private.trusted_backend() then
      raise exception 'Risco sem fornecedor precisa de dono no registro';
    end if;
  else
    new.is_demo := old.is_demo;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.open_mandatory_risk(p_assessment uuid, p_position smallint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s  record;
  v_a  public.assessments%rowtype;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin';
  end if;
  select * into v_a from public.assessments where id = p_assessment;
  select * into v_s from public.mandatory_status(p_assessment) s where s.item_position = p_position;
  if v_s is null or v_s.effect <> 'exige_aceite' or v_s.result <> 'nao_atende' then
    raise exception 'Só controle obrigatório "exige aceite" não atendido abre risco para aceite';
  end if;
  if v_s.risk_id is not null then
    return v_s.risk_id;
  end if;
  perform private.op_set('app.risk_origin', 'on', true);
  insert into public.vendor_risks (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
                                   existing_controls, response, source, source_ref, is_demo)
  values (v_a.vendor_id, left('Controle obrigatório não atendido: ' || v_s.code || ' · ' || v_s.title, 200),
          'seguranca', 3, 4, 3, 4, 'Descrever o controle compensatório antes de pedir o aceite.', 'tratar',
          'tprm', 'controle_obrigatorio:' || v_s.code, v_a.is_demo)
  returning id into v_id;
  perform private.op_set('app.risk_origin', 'off', true);
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.conclude_ripd_screening(p_id uuid, p_opinion text, p_likelihood integer, p_impact integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s public.ripd_screenings%rowtype;
  v_owner uuid;
  v_risk uuid;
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

  if v_s.result = 'alto_risco' then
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
       existing_controls, source, source_ref, risk_owner_id, is_demo, created_by)
    values
      (null, left('Privacidade: tratamento de alto risco sem RIPD (' || v_s.activity_code || ' ' || v_s.activity_name || ')', 200),
       'privacidade', p_likelihood, p_impact, p_likelihood, p_impact,
       'Residual igual ao inerente até o RIPD ser elaborado e as medidas aplicadas.',
       'privacidade', v_s.code, v_owner, false, auth.uid())
    returning id into v_risk;
    perform private.op_set('app.risk_origin', 'off', true);
  end if;

  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk
   where id = p_id;
  perform private.op_set('app.ripd_conclude', 'off', true);
  return v_risk;
end;
$function$;

-- 2. Marca de demonstração
create or replace function private.vendors_demo_guard()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.is_demo is distinct from old.is_demo and not private.trusted_backend() then
    raise exception 'A marca de demonstração é definida no cadastro e não muda depois';
  end if;
  return new;
end;
$$;
drop trigger if exists vendors_demo_guard on public.vendors;
create trigger vendors_demo_guard before update of is_demo on public.vendors
  for each row execute function private.vendors_demo_guard();

-- Fornecedor real não se apaga (o caminho é encerrar, com o histórico guardado).
drop policy if exists vendors_delete_admin on public.vendors;
create policy vendors_delete_admin on public.vendors for delete to authenticated
  using ((select public.is_admin()) and is_demo);

CREATE OR REPLACE FUNCTION public.vendor_requests_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() then
    return new; -- SQL Editor / seed
  end if;
  if tg_op = 'INSERT' then
    new.requester_id := auth.uid();
    new.status := 'enviada';
    new.vendor_id := null;
    new.is_demo := false;  -- 096: só a carga marca demonstração
    return new;
  end if;
  -- Only the triage fields may change after submission.
  if new.requester_id is distinct from old.requester_id or new.area_id <> old.area_id
     or new.vendor_name <> old.vendor_name or new.service_description <> old.service_description
     or new.business_need <> old.business_need or new.is_demo is distinct from old.is_demo then
    raise exception 'A solicitação não pode ser alterada depois de enviada';
  end if;
  if old.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;
  if new.status = 'recusada' and coalesce(char_length(trim(new.decision_note)), 0) < 10 then
    raise exception 'Informe o motivo da recusa (mínimo 10 caracteres)';
  end if;
  if new.status = 'em_avaliacao' and new.vendor_id is null then
    raise exception 'Use "Iniciar avaliação" para aceitar a solicitação';
  end if;
  return new;
end;
$function$;

-- 3. Limpar demonstração
-- A prova continua imutável. A única saída é a limpeza (marca interna, que o app não liga) e só para linha
-- de fornecedor ou risco de demonstração.
create or replace function private.demo_purge_row(p_vendor uuid, p_risk uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(private.op_get('app.demo_purge'), 'off') = 'on'
     and (exists (select 1 from public.vendors v where v.id = p_vendor and v.is_demo)
          or exists (select 1 from public.vendor_risks r where r.id = p_risk and r.is_demo));
$$;
revoke all on function private.demo_purge_row(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.evidence_files_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE'
     and private.demo_purge_row((to_jsonb(old) ->> 'vendor_id')::uuid, (to_jsonb(old) ->> 'risk_id')::uuid) then
    return old;
  end if;
  raise exception 'Evidência registrada não pode ser alterada nem apagada';
end;
$function$;

CREATE OR REPLACE FUNCTION private.assessment_complements_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if private.demo_purge_row((select a.vendor_id from public.assessments a where a.id = old.assessment_id), null) then
      return old;
    end if;
    raise exception 'Pedido de complemento não pode ser apagado';
  end if;
  if old.status <> 'aberto' then
    raise exception 'Pedido de complemento já fechado';
  end if;
  if (new.id, new.assessment_id, new.positions, new.reason, new.requested_by, new.requested_role,
      new.requested_at, new.due_before, new.due_after, new.before_answers, new.position_notes)
     is distinct from
     (old.id, old.assessment_id, old.positions, old.reason, old.requested_by, old.requested_role,
      old.requested_at, old.due_before, old.due_after, old.before_answers, old.position_notes) then
    raise exception 'Pedido de complemento não pode ser alterado';
  end if;
  if new.status <> 'aberto' and new.closed_at is null then
    new.closed_at := now();
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.purge_demo_data()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode limpar os dados de demonstração';
  end if;
  perform private.op_set('app.demo_purge', 'on', true);
  -- 096: dos registros que seguram os outros para os que são segurados. Tudo fica na trilha.
  delete from public.decision_rule_reviews x using public.vendor_decisions d, public.vendors v
   where x.decision_id = d.id and d.vendor_id = v.id and v.is_demo;
  delete from public.risk_closure_files x using public.vendor_risks r where x.risk_id = r.id and r.is_demo;
  delete from public.answer_evidence_files x using public.vendors v where x.vendor_id = v.id and v.is_demo;
  delete from public.evidence_files x using public.vendors v where x.vendor_id = v.id and v.is_demo;
  delete from public.assessment_complements x using public.assessments a, public.vendors v
   where x.assessment_id = a.id and a.vendor_id = v.id and v.is_demo;
  delete from public.vendor_decisions x using public.vendors v where x.vendor_id = v.id and v.is_demo;
  -- Risco aberto por triagem de RIPD fica: a triagem aponta para ele e não é da demonstração.
  delete from public.vendor_risks r
   where r.is_demo and not exists (select 1 from public.ripd_screenings s where s.risk_id = r.id);
  delete from public.assessments x using public.vendors v where x.vendor_id = v.id and v.is_demo;
  -- Questionário de demonstração usado por fornecedor real fica, senão a avaliação dele iria junto.
  delete from public.questionnaires q
   where q.is_demo and not exists (select 1 from public.assessments a where a.questionnaire_id = q.id);
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  delete from public.vendor_requests where is_demo;
  perform private.op_set('app.demo_purge', 'off', true);
  return v_count;
end;
$function$;

-- 4. Prova e parecer da ação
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
      select vendor_id, due_date into v_r_vendor, v_r_due from public.vendor_risks where id = new.risk_id;
    end if;
    if v_f_vendor is not null and v_r_vendor is not null and v_f_vendor <> v_r_vendor then
      raise exception 'Achado e risco da ação precisam ser do mesmo fornecedor';
    end if;
    new.vendor_id := coalesce(v_f_vendor, v_r_vendor);
    if new.vendor_id is null then
      raise exception 'Ação precisa de um achado ou risco existente';
    end if;
    new.due_date := coalesce(new.due_date, v_f_due, v_r_due);
    if new.due_date is null then
      raise exception 'Informe o prazo da ação';
    end if;
    if not private.trusted_backend() and new.due_date < v_today then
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

-- 5. Pedido de aceite
CREATE OR REPLACE FUNCTION public.risk_acceptances_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_risk     public.vendor_risks%rowtype;
  v_crit     boolean;
  v_months   int;
  v_appetite smallint;
begin
  -- Internal status changes made by the approval flow.
  if tg_op = 'UPDATE' and coalesce(private.op_get('app.approval_flow'), 'off') = 'on' then
    if new.risk_id <> old.risk_id or new.justification <> old.justification
       or new.valid_until <> old.valid_until or new.required_levels <> old.required_levels
       or new.above_appetite <> old.above_appetite then
      raise exception 'Só o status do aceite pode mudar no fluxo de aprovação';
    end if;
    return new;
  end if;

  -- SQL Editor (no JWT, database owner): trusted admin path used by the demo seed.
  if private.trusted_backend() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Aceite de risco é decidido pela alçada (tabela acceptance_approvals), não editado direto';
  end if;

  -- INSERT by an app user
  select * into v_risk from public.vendor_risks where id = new.risk_id;
  if v_risk.risk_owner_id is null then
    raise exception 'Defina o dono do risco antes de pedir o aceite';
  end if;
  select is_critical into v_crit from public.vendors where id = v_risk.vendor_id;
  v_crit := coalesce(v_crit, false);
  v_appetite := public.appetite_for(v_risk.category);
  new.above_appetite := v_appetite is not null and v_risk.residual_score > v_appetite;

  if v_risk.residual_score >= 20 or v_crit or new.above_appetite then
    new.required_levels := array['owner', 'committee'];
    v_months := 3;
  elsif v_risk.residual_score >= 10 then
    new.required_levels := array['owner', 'ciso'];
    v_months := 6;
  else
    new.required_levels := array['owner'];
    v_months := 12;
  end if;

  if new.valid_until <= (now() at time zone 'America/Sao_Paulo')::date or new.valid_until > ((now() at time zone 'America/Sao_Paulo')::date + make_interval(months => v_months))::date then
    raise exception 'Validade do aceite deve ser futura e de no máximo % meses para este nível de risco', v_months;
  end if;

  new.status := 'pendente';
  new.requested_by := auth.uid();
  new.decided_by := null;
  new.decided_at := null;
  -- 096: decisão e encerramento só existem depois do pedido
  new.decision_note := null;
  new.closed_at := null;
  new.closed_reason := null;
  new.created_at := now();
  return new;
end;
$function$;

-- 6. Complemento de questionário
drop policy if exists assessment_complements_select_member on public.assessment_complements;
drop policy if exists assessment_complements_select_scoped on public.assessment_complements;
create policy assessment_complements_select_scoped on public.assessment_complements for select to authenticated
  using ((select public.is_member()) and public.can_see_assessment(assessment_id));
-- Função de apoio de outras funções do banco; ninguém chama direto.
revoke execute on function public.complement_missing_positions(uuid) from public, anon, authenticated;

-- 7. Decisão vigente
CREATE OR REPLACE FUNCTION public.vendor_has_valid_decision(p_vendor uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (private.trusted_backend() or public.can_see_vendor(p_vendor)) and exists (  -- 096: só no escopo
    select 1 from public.vendor_decisions
     where vendor_id = p_vendor and status = 'vigente' and verdict <> 'vetado'
       and valid_until >= (now() at time zone 'America/Sao_Paulo')::date);
$function$;
