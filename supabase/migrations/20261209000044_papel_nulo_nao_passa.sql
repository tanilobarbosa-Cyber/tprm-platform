-- 044: Perfil desligado (ou visitante vencido) não passa nas checagens de papel.
--
-- Achado de 09/12/2026, ao construir a 043: app_role() devolve NULL quando a pessoa não tem
-- perfil ativo (is_active = false, visitante com access_expires_at vencido, ou sem perfil).
-- Em PL/pgSQL, "if not (has_mfa() and app_role() = 'x') then raise" vira "if not NULL", que é
-- NULL, e o IF não executa: a checagem não barra. O mesmo vale para "if not is_admin()",
-- "if not is_staff()" e "if not is_member()", porque essas funções também devolviam NULL.
-- Prova numa base descartável: membro do comitê desligado, com a sessão MFA ainda válida,
-- aprovou um apetite de risco (decide_risk_appetite). A RLS não era afetada (NULL nega).
--
-- Correção, sem mudar regra de negócio:
--   * is_admin, is_staff, is_member, can_edit_ropa, can_read_ropa_all, can_read_ripd_all,
--     can_fill_ripd, sees_all_vendors e in_my_areas passam a devolver false em vez de NULL
--     (coalesce). Isso fecha cerca de 30 funções que usam "if not is_admin()/is_staff()/
--     is_member()" sem editar cada uma.
--   * As 9 funções que testam o papel direto no IF ganham coalesce(..., false): aprovar exceção
--     de scorecard, concluir triagem de RIPD, propor/decidir/retirar controle obrigatório,
--     declarar ausência de controle obrigatório, propor e decidir apetite, papel do fornecedor
--     no tratamento.
--   * acceptance_approvals_guard: "v_role <> 'ciso'" vira "is distinct from" (defesa em
--     profundidade; a RLS de insert já barrava).
-- Os corpos abaixo são os da base com todas as migrações até a 043 (pg_get_functiondef), com
-- só essas linhas alteradas. Grants e donos são mantidos pelo CREATE OR REPLACE.
-- Normas: ISO/IEC 27001:2022 A.5.18 (direitos de acesso), A.8.2, A.8.3; NIST CSF 2.0 PR.AA-05.
-- Só dados sintéticos. Idempotente.

begin;

-- is_admin: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() = 'admin',
    false);
$function$;

-- is_staff: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst'),
    false);
$function$;

-- is_member: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.is_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo', 'visitante'),
    false);
$function$;

-- can_edit_ropa: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.can_edit_ropa()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('analyst', 'dpo'),
    false);
$function$;

-- can_read_ropa_all: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.can_read_ropa_all()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'visitante'),
    false);
$function$;

-- can_read_ripd_all: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.can_read_ripd_all()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'ciso', 'committee', 'visitante'),
    false);
$function$;

-- can_fill_ripd: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.can_fill_ripd(p_area uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and (
      public.app_role() in ('analyst', 'dpo')
      or (public.app_role() = 'risk_owner' and public.in_my_areas(p_area))
    ),
    false);
$function$;

-- sees_all_vendors: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.sees_all_vendors()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.is_member() and public.app_role() <> 'risk_owner',
    false);
$function$;

-- in_my_areas: nulo (perfil desligado, visitante vencido, sem perfil) vira false
CREATE OR REPLACE FUNCTION public.in_my_areas(p_area uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    p_area is not null and (
      p_area = public.my_area()
      or exists (select 1 from public.business_areas a where a.id = p_area and a.manager_id = auth.uid())
    ),
    false);
$function$;

-- approve_vendor_decision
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
    raise exception 'Só CISO ou comitê aprova exceção ao veredito';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision for update;
  if not found or v_d.status <> 'pendente' then
    raise exception 'Esta decisão não está pendente';
  end if;
  select is_critical into v_critical from public.vendors where id = v_d.vendor_id;
  if coalesce(v_critical, false) and v_role <> 'committee' then
    raise exception 'Só o comitê aprova exceção de fornecedor crítico';
  end if;
  if v_d.decided_by = auth.uid() then
    raise exception 'Segregação de funções: quem decidiu não aprova a própria exceção';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  if p_approve and (p_valid_until is null or p_valid_until <= current_date
                    or p_valid_until > (current_date + interval '12 months')::date) then
    raise exception 'Validade da exceção obrigatória: entre amanhã e 12 meses';
  end if;
  update public.vendor_decisions
     set approved_by = auth.uid(), approved_at = now(), approval_note = left(v_note, 1000),
         exception_valid_until = case when p_approve then p_valid_until end,
         status = case when p_approve then status else 'recusada' end
   where id = p_decision;
  if p_approve then
    perform public.decision_activate(p_decision);
  end if;
end;
$function$;

-- conclude_ripd_screening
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
    insert into public.vendor_risks
      (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
       existing_controls, source, source_ref, risk_owner_id, is_demo, created_by)
    values
      (null, left('Privacidade: tratamento de alto risco sem RIPD (' || v_s.activity_code || ' ' || v_s.activity_name || ')', 200),
       'privacidade', p_likelihood, p_impact, p_likelihood, p_impact,
       'Residual igual ao inerente até o RIPD ser elaborado e as medidas aplicadas.',
       'privacidade', v_s.code, v_owner, false, auth.uid())
    returning id into v_risk;
  end if;

  perform set_config('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk
   where id = p_id;
  perform set_config('app.ripd_conclude', 'off', true);
  return v_risk;
end;
$function$;

-- deactivate_mandatory_control
CREATE OR REPLACE FUNCTION public.deactivate_mandatory_control(p_id uuid, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() in ('ciso', 'committee'), false) then
    raise exception 'Só CISO ou comitê retira controle obrigatório';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.mandatory_controls
     set status = 'inativo', decision_note = left(v_note, 1000), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'aprovado' and proposed_by <> auth.uid();
  if not found then
    raise exception 'Controle obrigatório não encontrado, não aprovado, ou foi você quem propôs';
  end if;
end;
$function$;

-- decide_mandatory_control
CREATE OR REPLACE FUNCTION public.decide_mandatory_control(p_id uuid, p_approve boolean, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_m    public.mandatory_controls%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() in ('ciso', 'committee'), false) then
    raise exception 'Só CISO ou comitê aprova controle obrigatório';
  end if;
  select * into v_m from public.mandatory_controls where id = p_id for update;
  if not found or v_m.status <> 'proposto' then
    raise exception 'Esta proposta não está pendente';
  end if;
  if v_m.proposed_by = auth.uid() then
    raise exception 'Segregação de funções: quem propôs não aprova';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.mandatory_controls
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
   where id = p_id;
  if p_approve then
    update public.org_settings set mandatory_none_by = null, mandatory_none_at = null, mandatory_none_note = null
     where id = true;
  end if;
end;
$function$;

-- decide_risk_appetite
CREATE OR REPLACE FUNCTION public.decide_risk_appetite(p_id uuid, p_approve boolean, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p    public.risk_appetite%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_r    record;
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() = 'committee', false) then
    raise exception 'Só o comitê aprova o apetite de risco';
  end if;
  select * into v_p from public.risk_appetite where id = p_id for update;
  if not found or v_p.status <> 'proposto' then
    raise exception 'Esta proposta de apetite não está pendente';
  end if;
  if v_p.proposed_by = auth.uid() then
    raise exception 'Segregação de funções: quem propôs o apetite não aprova';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para decidir o apetite';
  end if;

  if not p_approve then
    update public.risk_appetite set status = 'recusado', decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
     where id = p_id;
    return;
  end if;

  update public.risk_appetite set status = 'substituido', superseded_at = now() where category = v_p.category and status = 'vigente';
  update public.risk_appetite set status = 'vigente', decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000),
         next_review_at = ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date
   where id = p_id;

  -- Lower appetite: open acceptances above it without the committee are void.
  for v_r in
    select distinct a.risk_id from public.risk_acceptances a
      join public.vendor_risks r on r.id = a.risk_id
     where r.category = v_p.category and r.residual_score > v_p.max_residual
       and a.status in ('pendente', 'aprovado') and not ('committee' = any (a.required_levels))
  loop
    perform public.close_risk_acceptances(v_r.risk_id, 'invalidado',
      format('Apetite de %s mudou para %s: aceite exige o comitê', v_p.category, v_p.max_residual));
    perform set_config('app.risk_review', 'on', true);
    update public.vendor_risks
       set status = 'aberto', response = 'tratar', next_review_at = (now() at time zone 'America/Sao_Paulo')::date
     where id = v_r.risk_id and status = 'aceito';
    perform set_config('app.risk_review', 'off', true);
  end loop;
end;
$function$;

-- declare_no_mandatory_controls
CREATE OR REPLACE FUNCTION public.declare_no_mandatory_controls(p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() in ('ciso', 'committee'), false) then
    raise exception 'Só CISO ou comitê registra a decisão';
  end if;
  if exists (select 1 from public.mandatory_controls where status = 'aprovado') then
    raise exception 'Há controles obrigatórios aprovados; retire-os antes';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.org_settings
     set mandatory_none_by = auth.uid(), mandatory_none_at = now(), mandatory_none_note = left(v_note, 1000)
   where id = true;
end;
$function$;

-- propose_mandatory_control
CREATE OR REPLACE FUNCTION public.propose_mandatory_control(p_control_code text, p_effect text, p_rationale text, p_solution_types text[] DEFAULT NULL::text[], p_tiers smallint[] DEFAULT NULL::smallint[], p_personal_data_only boolean DEFAULT false, p_integration_only boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_control uuid;
  v_id      uuid;
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() in ('analyst', 'ciso'), false) then
    raise exception 'Só analista ou CISO propõe controle obrigatório';
  end if;
  select id into v_control from public.controls where code = p_control_code and active;
  if v_control is null then
    raise exception 'Controle % não existe ou está inativo na biblioteca', p_control_code;
  end if;
  insert into public.mandatory_controls (control_id, solution_types, tiers, personal_data_only, integration_only,
                                         effect, rationale, proposed_by)
  values (v_control, nullif(p_solution_types, '{}'), nullif(p_tiers, '{}'), coalesce(p_personal_data_only, false),
          coalesce(p_integration_only, false), p_effect, btrim(p_rationale), auth.uid())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Este controle já está marcado como obrigatório ou tem proposta pendente';
end;
$function$;

-- propose_risk_appetite
CREATE OR REPLACE FUNCTION public.propose_risk_appetite(p_category text, p_max smallint, p_statement text, p_rationale text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() = 'ciso', false) then
    raise exception 'Só o CISO propõe o apetite de risco (admin é papel técnico)';
  end if;
  if exists (select 1 from public.risk_appetite where category = p_category and status = 'proposto') then
    raise exception 'Já existe proposta pendente para esta categoria';
  end if;
  insert into public.risk_appetite (category, max_residual, statement, rationale, status, proposed_by)
  values (p_category, p_max, btrim(coalesce(p_statement, '')), btrim(coalesce(p_rationale, '')), 'proposto', auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;

-- set_vendor_privacy_role
CREATE OR REPLACE FUNCTION public.set_vendor_privacy_role(p_vendor uuid, p_role text, p_parent uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.is_staff() or (public.has_mfa() and public.app_role() = 'dpo'), false) then
    raise exception 'Somente analista, admin ou Encarregado definem o papel no tratamento';
  end if;
  if p_role is not null and p_role not in ('nao_trata', 'operador', 'suboperador', 'controlador', 'controlador_conjunto') then
    raise exception 'Papel no tratamento: valor inválido';
  end if;
  update public.vendors
     set privacy_role = p_role,
         privacy_role_parent_id = case when p_role = 'suboperador' then p_parent end,
         privacy_role_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_vendor;
  if not found then
    raise exception 'Papel no tratamento: fornecedor não encontrado';
  end if;
end;
$function$;

-- acceptance_approvals_guard: defesa em profundidade (a RLS de insert já barra quem não é membro)
CREATE OR REPLACE FUNCTION public.acceptance_approvals_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_acc  public.risk_acceptances%rowtype;
  v_risk public.vendor_risks%rowtype;
  v_role text := public.app_role();
begin
  if auth.uid() is null then
    raise exception 'Aprovação exige um usuário autenticado';
  end if;

  select * into v_acc from public.risk_acceptances where id = new.acceptance_id;
  select * into v_risk from public.vendor_risks where id = v_acc.risk_id;

  if v_acc.status <> 'pendente' then
    raise exception 'Este aceite já foi decidido, venceu ou foi invalidado';
  end if;
  if v_acc.valid_until < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Validade do aceite já passou: peça um novo aceite';
  end if;
  if not (new.level = any (v_acc.required_levels)) then
    raise exception 'Este nível de aprovação não é exigido para este aceite';
  end if;
  if auth.uid() = v_acc.requested_by or auth.uid() = v_risk.created_by then
    raise exception 'Segregação de funções: quem registrou o risco ou pediu o aceite não pode aprovar';
  end if;
  if new.level = 'owner' and auth.uid() is distinct from v_risk.risk_owner_id then
    raise exception 'Só o dono deste risco pode assinar o nível "dono do risco"';
  end if;
  if new.level = 'ciso' and v_role is distinct from 'ciso' then  -- 044: nulo não passa
    raise exception 'Só o CISO pode assinar este nível';
  end if;
  if new.level = 'committee' and v_role is distinct from 'committee' then  -- 044: nulo não passa
    raise exception 'Só o comitê ou a diretoria pode assinar este nível';
  end if;
  if new.decision = 'rejeitado' and coalesce(char_length(btrim(new.note)), 0) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para rejeitar o aceite';
  end if;

  new.approver_id := auth.uid();
  new.decided_at := now();
  return new;
end;
$function$;

commit;
