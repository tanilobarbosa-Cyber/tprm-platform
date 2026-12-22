-- Fatia U16 da etapa 1b (revisão independente de 19/12/2026, achado M7, caso G02).
-- Problema: as travas confiavam em duas coisas que quem chama consegue forjar numa conexão SQL.
--   1. Flags de sessão: set_config('app.acceptance_ok', 'on') e outras 11 ("app.approval_flow",
--      "app.portal", "tprm.vendor_integration"...). A função certa ligava a flag e a trava deixava
--      passar; quem ligasse a flag na mão passava também. Pela API (PostgREST) não dá para rodar
--      set_config, mas basta uma função futura que receba o nome de uma configuração, ou um acesso SQL
--      indevido, para furar a trava.
--   2. "Sem usuário = caminho confiável": várias travas liberavam tudo quando auth.uid() é nulo. Isso
--      vale para o SQL Editor e o cron, mas também para o papel anônimo da API, que não tem usuário.
-- Correção:
--   1. As marcas de operação vão para private.op_flags, uma tabela que só o dono do banco grava, com a
--      transação em que valem. private.op_set (só o dono executa) liga e desliga a marca; private.op_get
--      (qualquer papel lê) diz se ela está ligada NESTA transação. set_config com os nomes antigos não
--      faz mais nada. A marca some quando a função a desliga e não sobrevive à transação.
--   2. private.trusted_backend() substitui "auth.uid() is null": só é caminho confiável quem não tem
--      usuário E não é o papel anônimo nem o autenticado (SQL Editor, cron, gancho de cadastro).
-- O corpo de cada função abaixo é o vigente na 062; só mudam as chamadas marcadas acima
-- (set_config -> private.op_set, current_setting -> private.op_get, auth.uid() is [not] null ->
-- [not] private.trusted_backend()). log_access fica como está: lá, sem usuário é negado, não liberado.
begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create table if not exists private.op_flags (
  xid   xid8 not null,
  name  text not null,
  value text not null,
  primary key (xid, name)
);
comment on table private.op_flags is
  'U16 (063): marcas de operação por transação. Só o dono grava (por private.op_set); substitui as flags de sessão.';
revoke all on table private.op_flags from public, anon, authenticated, service_role;

-- Liga (valor) ou desliga ('off' ou vazio) a marca na transação atual. Mesma assinatura de set_config,
-- para o corpo das funções mudar só no nome. Sem grant: só o dono (as funções security definer) executa.
create or replace function private.op_set(p_name text, p_value text, p_local boolean default true)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(p_local, false) then
    raise exception 'Marca de operação só vale para a transação (is_local = true)';
  end if;
  -- limpeza: marcas de transações que já terminaram (a função esqueceu de desligar ou deu commit)
  delete from private.op_flags f
   where f.xid <> pg_current_xact_id() and pg_xact_status(f.xid) is distinct from 'in progress';
  if coalesce(p_value, '') in ('', 'off') then
    delete from private.op_flags f where f.xid = pg_current_xact_id() and f.name = p_name;
  else
    insert into private.op_flags (xid, name, value) values (pg_current_xact_id(), p_name, p_value)
    on conflict (xid, name) do update set value = excluded.value;
  end if;
  return p_value;
end;
$$;
revoke all on function private.op_set(text, text, boolean) from public, anon, authenticated, service_role;

-- Valor da marca na transação atual, ou nulo. Qualquer papel lê (as travas que rodam como quem chama).
create or replace function private.op_get(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select f.value from private.op_flags f
   where f.xid = pg_current_xact_id_if_assigned() and f.name = p_name
$$;
revoke all on function private.op_get(text) from public;
grant execute on function private.op_get(text) to anon, authenticated, service_role;

-- Caminho confiável: sem usuário e fora dos papéis da API (anon, authenticated).
-- O papel vem de SET ROLE (o PostgREST troca para anon ou authenticated) e das claims do JWT.
create or replace function private.trusted_backend()
returns boolean
language sql
stable
set search_path = ''
as $$
  select auth.uid() is null
     and coalesce(nullif(current_setting('role', true), ''), 'none') not in ('anon', 'authenticated')
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '')
         not in ('anon', 'authenticated')
$$;
revoke all on function private.trusted_backend() from public;
grant execute on function private.trusted_backend() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------
-- Funções reescritas (corpo vigente na 062; só as chamadas descritas no cabeçalho mudam)
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acceptance_approvals_apply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_required text[];
  v_done int;
begin
  select required_levels into v_required from public.risk_acceptances where id = new.acceptance_id;

  perform private.op_set('app.approval_flow', 'on', true);
  if new.decision = 'rejeitado' then
    update public.risk_acceptances
      set status = 'rejeitado', decided_by = new.approver_id, decided_at = now(), decision_note = new.note
      where id = new.acceptance_id;
  else
    select count(*) into v_done from public.acceptance_approvals
      where acceptance_id = new.acceptance_id and decision = 'aprovado';
    if v_done >= cardinality(v_required) then
      update public.risk_acceptances
        set status = 'aprovado', decided_by = new.approver_id, decided_at = now(), decision_note = new.note
        where id = new.acceptance_id;
    end if;
  end if;
  perform private.op_set('app.approval_flow', 'off', true);
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.acceptance_approvals_block_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' and coalesce(private.op_get('app.demo_purge'), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Assinatura de aceite não pode ser alterada nem apagada';
end;
$function$;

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
  if private.trusted_backend() then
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

CREATE OR REPLACE FUNCTION public.assessments_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_q public.questionnaires%rowtype;
begin
  select * into v_q from public.questionnaires where id = new.questionnaire_id;
  if v_q.vendor_id is not null and v_q.vendor_id <> new.vendor_id then
    raise exception 'O questionário foi montado para outro fornecedor';
  end if;
  new.is_demo := coalesce((select is_demo from public.vendors where id = new.vendor_id), false);
  -- 054 (C1.3): vale também para questionário genérico (sem fornecedor). Trava ao criar a avaliação
  -- ou trocar o questionário; avaliação que fica para trás quando o tier sobe é "desatualizada" (052).
  if (tg_op = 'INSERT' or new.questionnaire_id is distinct from old.questionnaire_id) and v_q.tier is not null
     and exists (select 1 from public.vendors v where v.id = new.vendor_id and v.tier is not null and v.tier < v_q.tier) then
    raise exception 'Questionário de Tier % não serve para fornecedor Tier %: monte um questionário do tier do fornecedor',
      v_q.tier, (select v.tier from public.vendors v where v.id = new.vendor_id);
  end if;
  if tg_op = 'INSERT' and not private.trusted_backend() then
    new.status := 'rascunho';
    new.token_hash := null;
    new.token_expires_at := null;
    new.created_by := auth.uid();
    if new.due_date < current_date + 3 then
      raise exception 'Prazo mínimo de 3 dias para o fornecedor responder';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.block_visitor_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.trusted_backend() and public.is_visitor() then
    raise exception 'Somente leitura: visitante não altera dados';
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.business_areas_manager_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.manager_change_reason := case when new.manager_id is not null then 'Gestor definido na criação da área' end;
    new.manager_changed_at := case when new.manager_id is not null then now() end;
    return new;
  end if;
  if new.manager_id is not distinct from old.manager_id then
    new.manager_change_reason := old.manager_change_reason; -- motivo só muda junto com o gestor
    new.manager_changed_at := old.manager_changed_at;
    return new;
  end if;
  new.manager_changed_at := now();
  if coalesce(private.op_get('app.area_manager'), 'off') = 'on' then
    return new; -- set_area_manager(): motivo já validado
  end if;
  if new.manager_id is null and not exists (
       select 1 from public.profiles p where p.user_id = old.manager_id and p.is_active) then
    new.manager_change_reason := 'Gestor desativado: área sem gestor até o admin definir outro';
    return new; -- deactivate_member()
  end if;
  if private.trusted_backend() then
    if new.manager_change_reason is not distinct from old.manager_change_reason then
      new.manager_change_reason := 'Alterado pelo dono do banco (SQL Editor)';
    end if;
    return new;
  end if;
  raise exception 'Troca de gestor da área: use "Áreas e pessoas", com motivo';
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_risk_acceptances(p_risk uuid, p_status text, p_reason text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_n integer;
begin
  perform private.op_set('app.approval_flow', 'on', true);
  update public.risk_acceptances
     set status = p_status, closed_at = now(), closed_reason = left(p_reason, 300)
   where risk_id = p_risk and status in ('pendente', 'aprovado');
  get diagnostics v_n = row_count;
  perform private.op_set('app.approval_flow', 'off', true);
  return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_vendor_risk(p_risk uuid, p_reason text, p_evidence text DEFAULT NULL::text, p_file_path text DEFAULT NULL::text, p_file_name text DEFAULT NULL::text, p_sha256 text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor_status text;
  v_risk_status   text;
  v_obj           record;
  v_has_file      boolean := p_file_path is not null;
  v_evidence      text := nullif(left(btrim(coalesce(p_evidence, '')), 500), '');
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin encerra o risco';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Informe o motivo do encerramento (mínimo 10 caracteres e duas palavras diferentes)';
  end if;

  select r.status, v.status into v_risk_status, v_vendor_status
    from public.vendor_risks r left join public.vendors v on v.id = r.vendor_id
   where r.id = p_risk
   for update of r;
  if v_risk_status is null or v_risk_status = 'encerrado' then
    raise exception 'Este risco não pode ser encerrado';
  end if;

  if v_has_file then
    if public.risk_file_path_risk(p_file_path) is distinct from p_risk or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'Arquivo de evidência inválido';
    end if;
    select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size,
           coalesce(o.owner_id, o.owner::text) as owner
      into v_obj
      from storage.objects o
     where o.bucket_id = 'evidencias' and o.name = p_file_path;
    if v_obj.owner is distinct from auth.uid()::text then
      raise exception 'Arquivo de evidência inválido';
    end if;
    if v_obj.mime not in ('application/pdf', 'image/png', 'image/jpeg') or v_obj.size not between 1 and 5242880 then
      raise exception 'Arquivo de evidência fora do padrão (PDF, PNG ou JPG até 5 MB)';
    end if;
  end if;

  if v_vendor_status in ('em_offboarding', 'encerrado')
     and not v_has_file and coalesce(char_length(v_evidence), 0) < 3 then
    raise exception 'Informe a evidência do encerramento: anexe o arquivo ou escreva a referência (ex.: certificado de destruição dos dados)';
  end if;

  if v_has_file then
    insert into public.risk_closure_files (risk_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
    values (p_risk, p_file_path,
            left(coalesce(nullif(btrim(regexp_replace(coalesce(p_file_name, ''), '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
            v_obj.mime, v_obj.size, p_sha256, auth.uid());
  end if;

  perform private.op_set('app.risk_close', 'on', true);
  update public.vendor_risks
     set status           = 'encerrado',
         closed_at        = now(),
         closed_by        = auth.uid(),
         closure_reason   = left(btrim(p_reason), 1000),
         closure_evidence = coalesce(v_evidence, case when v_has_file then 'Arquivo anexado' end)
   where id = p_risk;
  perform private.op_set('app.risk_close', 'off', true);
  perform public.close_risk_acceptances(p_risk, 'invalidado', 'Risco encerrado: ' || left(btrim(p_reason), 270));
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

  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk
   where id = p_id;
  perform private.op_set('app.ripd_conclude', 'off', true);
  return v_risk;
end;
$function$;

CREATE OR REPLACE FUNCTION public.controls_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() then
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
$function$;

CREATE OR REPLACE FUNCTION public.deactivate_member(p_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer := 0;
  v_n integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode desativar pessoas';
  end if;
  if p_user = auth.uid() then
    raise exception 'Você não pode desativar a si mesmo';
  end if;

  update public.profiles set is_active = false where user_id = p_user;
  update public.business_areas set manager_id = null where manager_id = p_user;

  perform private.op_set('app.owner_transfer', 'on', true);

  update public.vendors v
     set business_owner_id = a.manager_id,
         owner_change_reason = 'Dono anterior desativado: transferido ao gestor da área',
         owner_transferred_at = now()
    from public.business_areas a
   where v.business_owner_id = p_user and a.id = v.area_id;
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  -- Vendors without area: owner cleared, still flagged.
  update public.vendors
     set business_owner_id = null,
         owner_change_reason = 'Dono anterior desativado: sem área definida',
         owner_transferred_at = now()
   where business_owner_id = p_user;
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  update public.vendor_risks r
     set risk_owner_id = v.business_owner_id,
         owner_change_reason = 'Dono anterior desativado: transferido ao dono de negócio atual',
         owner_transferred_at = now()
    from public.vendors v
   where r.risk_owner_id = p_user and v.id = r.vendor_id and r.status <> 'encerrado';
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  perform private.op_set('app.owner_transfer', 'off', true);
  return v_count;
end;
$function$;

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
    perform private.op_set('app.risk_review', 'on', true);
    update public.vendor_risks
       set status = 'aberto', response = 'tratar', next_review_at = (now() at time zone 'America/Sao_Paulo')::date
     where id = v_r.risk_id and status = 'aceito';
    perform private.op_set('app.risk_review', 'off', true);
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.expire_risk_acceptances()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_acc   record;
  v_n     integer := 0;
begin
  -- Only the scheduler / SQL Editor (no logged-in user) or an admin.
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin ou a rotina diária vence aceites';
  end if;

  for v_acc in
    select a.id, a.risk_id, a.status from public.risk_acceptances a
     where a.status in ('pendente', 'aprovado') and a.valid_until < v_today
     for update
  loop
    perform private.op_set('app.approval_flow', 'on', true);
    update public.risk_acceptances
       set status = 'vencido', closed_at = now(),
           closed_reason = case when v_acc.status = 'aprovado' then 'Validade do aceite terminou'
                                else 'Pedido não foi assinado dentro da validade' end
     where id = v_acc.id;
    perform private.op_set('app.approval_flow', 'off', true);

    if v_acc.status = 'aprovado' then
      perform private.op_set('app.risk_review', 'on', true);
      update public.vendor_risks
         set status = 'aberto', response = 'tratar', next_review_at = v_today
       where id = v_acc.risk_id and status = 'aceito';
      perform private.op_set('app.risk_review', 'off', true);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.extend_finding(p_finding uuid, p_due date, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old date;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode prorrogar';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Informe o motivo da prorrogação (mínimo 10 caracteres)';
  end if;
  select due_date into v_old from public.findings where id = p_finding and status not in ('encerrado', 'descartado');
  if v_old is null then
    raise exception 'Este achado não pode ser prorrogado';
  end if;
  if p_due is null or p_due <= v_old or p_due > v_old + 180 then
    raise exception 'Novo prazo deve ser depois do atual e no máximo 180 dias além dele';
  end if;
  perform private.op_set('app.finding_extend', 'on', true);
  update public.findings
     set due_date = p_due, due_extended = true,
         description = left(coalesce(description, '') || E'\n[Prorrogado de ' || to_char(v_old, 'DD/MM/YYYY')
                            || ' para ' || to_char(p_due, 'DD/MM/YYYY') || ': ' || btrim(p_reason) || ']', 2000)
   where id = p_finding;
  perform private.op_set('app.finding_extend', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.extend_visitor(p_email text, p_days integer)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_until timestamptz := now() + make_interval(days => p_days);
begin
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin renova visitante';
  end if;
  if p_days not between 0 and 30 then
    raise exception 'Acesso de visitante: de 0 a 30 dias';
  end if;
  update public.profiles p set access_expires_at = v_until
   where p.role = 'visitante'
     and p.user_id = (select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)));
  if not found then
    raise exception 'Visitante não encontrado';
  end if;
  return v_until;
end;
$function$;

CREATE OR REPLACE FUNCTION public.findings_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_closed_old boolean;
  v_closed_new boolean;
begin
  if tg_op = 'INSERT' then
    if new.owner_id is null then
      select business_owner_id into new.owner_id from public.vendors where id = new.vendor_id;
    end if;
    new.due_date := (now() at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(new.severity);
    new.due_extended := false;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.status := 'aberto';
    new.closed_by := null;
    new.closed_at := null;
    return new;
  end if;

  new.vendor_id     := old.vendor_id;
  new.assessment_id := old.assessment_id;
  new.item_position := old.item_position;
  new.origin        := old.origin;
  new.rule_version  := old.rule_version;
  new.answer        := old.answer;
  new.created_by    := old.created_by;
  new.created_at    := old.created_at;

  if new.severity is distinct from old.severity then
    if coalesce(char_length(btrim(new.severity_reason)), 0) < 10
       or new.severity_reason is not distinct from old.severity_reason then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para mudar a severidade do achado';
    end if;
    if not old.due_extended then
      new.due_date := (old.created_at at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(new.severity);
    end if;
  end if;

  if new.due_date is distinct from old.due_date
     and new.severity is not distinct from old.severity
     and coalesce(private.op_get('app.finding_extend'), 'off') <> 'on' then
    raise exception 'Prazo do achado só muda por prorrogação com justificativa';
  end if;

  v_closed_old := old.status in ('encerrado', 'descartado');
  v_closed_new := new.status in ('encerrado', 'descartado');

  if v_closed_new and new.status is distinct from old.status then
    if coalesce(char_length(btrim(new.closure_note)), 0) < 10 then
      raise exception 'Informe como o achado foi corrigido ou por que foi descartado (mínimo 10 caracteres)';
    end if;
    if not private.trusted_backend() then
      if new.status = 'encerrado' then
        if not exists (select 1 from public.remediation_actions a where a.finding_id = old.id and a.status = 'concluida')
           or exists (select 1 from public.remediation_actions a
                      where a.finding_id = old.id and a.status in ('aberta', 'em_andamento', 'aguardando_validacao')) then
          raise exception 'Achado só encerra com ação validada por outra pessoa e nenhuma ação em aberto';
        end if;
      elsif auth.uid() = old.created_by then
        raise exception 'Segregação de funções: quem registrou o achado não pode descartá-lo';
      end if;
    end if;
    new.closed_by := auth.uid();
    new.closed_at := now();
  elsif not v_closed_new and v_closed_old then
    new.closed_by := null;
    new.closed_at := null;
  else
    new.closed_by := old.closed_by;
    new.closed_at := old.closed_at;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.findings_severity_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_old int := array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity);
  v_new int := array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity);
begin
  if current_user <> 'authenticated' or private.trusted_backend() then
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
$function$;

CREATE OR REPLACE FUNCTION public.indicator_targets_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() then
    return coalesce(new, old); -- SQL Editor: caminho confiável, ainda na trilha
  end if;
  if tg_op <> 'UPDATE' or coalesce(private.op_get('app.indicator_target'), 'off') <> 'on' then
    raise exception 'Indicadores: a meta só muda pela função set_indicator_target (admin, com motivo)';
  end if;
  if new.code <> old.code or new.grp <> old.grp or new.unit <> old.unit then
    raise exception 'Indicadores: código, grupo e unidade não mudam';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.invite_visitor(p_email text, p_name text, p_days integer DEFAULT 30)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin convida visitante';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Acesso de visitante: de 1 a 30 dias';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Este e-mail já tem conta. Use extend_visitor para renovar o acesso';
  end if;
  if exists (select 1 from public.visitor_invites i where lower(i.email) = v_email and i.used_at is null) then
    raise exception 'Já existe convite aberto para este e-mail';
  end if;
  if exists (select 1 from public.vendor_contacts c where lower(c.email) = v_email) then
    raise exception 'Este e-mail é de contato de fornecedor';
  end if;
  insert into public.signup_allowlist (email, reason)
  values (v_email, 'Convite de visitante da demo (' || p_days || ' dias de acesso)');
  insert into public.visitor_invites (email, display_name, access_days)
  values (v_email, btrim(p_name), p_days)
  returning id into v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.orphan_auth_users()
 RETURNS TABLE(user_id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at
    from auth.users u
   where (public.is_admin() or private.trusted_backend())
     and not exists (select 1 from public.profiles p where p.user_id = u.id)
     and not exists (select 1 from public.vendor_contacts c where c.user_id = u.id or (lower(c.email) = lower(u.email) and c.active))
   order by u.created_at;
$function$;

CREATE OR REPLACE FUNCTION public.portal_action_submit(p_token text, p_action uuid, p_evidence text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid := public.portal_action_vendor(p_token);
begin
  if v_vendor is null then
    raise exception 'Link inválido ou expirado';
  end if;
  if coalesce(char_length(btrim(p_evidence)), 0) < 10 or char_length(p_evidence) > 2000 then
    raise exception 'Descreva a evidência (entre 10 e 2000 caracteres)';
  end if;
  perform private.op_set('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence),
         submitted_by = null, submitted_at = now()
   where id = p_action and vendor_id = v_vendor and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform private.op_set('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform private.op_set('app.portal', 'off', true);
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
  delete from public.vendor_risks where is_demo;
  delete from public.questionnaires where is_demo;
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  delete from public.vendor_requests where is_demo;
  perform private.op_set('app.demo_purge', 'off', true);
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(),
          coalesce(public.app_role(),
                   case when coalesce(private.op_get('app.portal'), 'off') = 'on' then 'fornecedor_portal' end,
                   current_user::text),
          tg_op, 'remediation_actions', coalesce(new.id, old.id)::text,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_validation_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'concluida' and old.status = 'aguardando_validacao' and not private.trusted_backend() then
    if coalesce((new.validation_checklist ->> 'matches')::boolean, false) is not true
       or coalesce((new.validation_checklist ->> 'readable')::boolean, false) is not true
       or coalesce((new.validation_checklist ->> 'scope')::boolean, false) is not true then
      raise exception 'Validação exige os 3 itens do checklist marcados';
    end if;
    if coalesce(char_length(btrim(new.validation_note)), 0) < 10
       or new.validation_note is not distinct from old.validation_note then
      raise exception 'Escreva o parecer da validação (mínimo 10 caracteres)';
    end if;
    new.validation_checklist := jsonb_build_object('matches', true, 'readable', true, 'scope', true, 'at', now());
  else
    -- Checklist only changes together with the validation.
    new.validation_checklist := old.validation_checklist;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_visibility()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.visible_to_vendor := (new.owner_party = 'fornecedor');
  elsif new.visible_to_vendor is distinct from old.visible_to_vendor
        and not private.trusted_backend() and not public.is_staff() then
    raise exception 'Só analista ou admin muda o que o fornecedor vê';
  end if;
  if new.status = 'aguardando_validacao' and (tg_op = 'INSERT' or old.status <> 'aguardando_validacao') then
    new.submitted_via := case when coalesce(private.op_get('app.portal'), 'off') = 'on' then 'portal' else 'app' end;
  elsif tg_op = 'UPDATE' then
    new.submitted_via := old.submitted_via;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ripd_screenings_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_act public.processing_activities%rowtype;
  v_concluding boolean := coalesce(private.op_get('app.ripd_conclude'), 'off') = 'on';
begin
  if tg_op = 'INSERT' then
    -- Read the operation as the owner: the caller already passed RLS on the insert (can_fill_ripd).
    select * into v_act from public.processing_activities where id = new.activity_id;
    if v_act.id is null then
      raise exception 'RIPD: operação do ROPA não encontrada';
    end if;
    if v_act.status = 'encerrada' then
      raise exception 'RIPD: a operação está encerrada no ROPA';
    end if;
    new.code := 'RIPD-' || lpad(nextval('public.ripd_screenings_code_seq')::text, 3, '0');
    new.activity_code := v_act.code;
    new.activity_name := v_act.name;
    new.area_id := v_act.area_id;
    new.status := 'rascunho';
    new.dpo_opinion := null;
    new.concluded_by := null;
    new.concluded_at := null;
    new.risk_id := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    if old.status = 'concluida' then
      raise exception 'RIPD: triagem concluída não muda; abra uma nova triagem para a operação';
    end if;
    new.code := old.code;
    new.activity_id := old.activity_id;
    new.activity_code := old.activity_code;
    new.activity_name := old.activity_name;
    new.area_id := old.area_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Conclusion fields only through conclude_ripd_screening().
    if not v_concluding then
      new.status := old.status;
      new.dpo_opinion := old.dpo_opinion;
      new.concluded_by := old.concluded_by;
      new.concluded_at := old.concluded_at;
      new.risk_id := old.risk_id;
    end if;
    select * into v_act from public.processing_activities where id = new.activity_id;
  end if;

  -- A fact from the ROPA cannot be denied in the screening.
  if (v_act.has_sensitive or v_act.has_children) and not new.s_sensitive_or_vulnerable then
    raise exception 'RIPD: a operação tem dado sensível ou de criança/adolescente no ROPA; marque o critério específico (d)';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.risk_acceptance_letters_block_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' and coalesce(private.op_get('app.demo_purge'), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Carta de aceite não pode ser alterada nem apagada';
end;
$function$;

CREATE OR REPLACE FUNCTION public.risk_acceptances_apply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status <> 'aprovado') then
    perform private.op_set('app.acceptance_ok', 'on', true);
    update public.vendor_risks set status = 'aceito', response = 'aceitar' where id = new.risk_id;
    perform private.op_set('app.acceptance_ok', 'off', true);
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.risk_acceptances_conditions_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not private.trusted_backend() and coalesce(char_length(btrim(new.compensating_controls)), 0) < 20 then
    raise exception 'Informe os controles compensatórios e as condições do aceite (mínimo 20 caracteres)';
  end if;
  return new;
end;
$function$;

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

  if new.valid_until <= current_date or new.valid_until > (current_date + make_interval(months => v_months))::date then
    raise exception 'Validade do aceite deve ser futura e de no máximo % meses para este nível de risco', v_months;
  end if;

  new.status := 'pendente';
  new.requested_by := auth.uid();
  new.decided_by := null;
  new.decided_at := null;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.risk_review_apply(p_risk uuid, p_likelihood integer, p_impact integer, p_res_likelihood integer, p_res_impact integer, p_tgt_likelihood integer, p_tgt_impact integer, p_tgt_date date, p_category text, p_response text, p_note text, p_by uuid)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_next date;
begin
  v_next := (now() at time zone 'America/Sao_Paulo')::date
            + make_interval(months => public.risk_review_months(p_res_likelihood * p_res_impact));
  perform private.op_set('app.risk_review', 'on', true);
  update public.vendor_risks
     set likelihood          = p_likelihood,
         impact              = p_impact,
         category            = p_category,
         response            = p_response,
         residual_likelihood = p_res_likelihood,
         residual_impact     = p_res_impact,
         target_likelihood   = p_tgt_likelihood,
         target_impact       = p_tgt_impact,
         target_date         = p_tgt_date,
         next_review_at      = v_next,
         last_reviewed_at    = now(),
         last_reviewed_by    = p_by,
         last_review_note    = left(btrim(p_note), 1000)
   where id = p_risk and status <> 'encerrado';
  if not found then
    perform private.op_set('app.risk_review', 'off', true);
    raise exception 'Este risco não pode ser revisado';
  end if;
  perform private.op_set('app.risk_review', 'off', true);
  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.rotate_outbox_key()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin gera a chave da fila de e-mail';
  end if;
  insert into public.email_outbox_keys (id, key_hash, rotated_at, rotated_by)
  values (true, sha256(convert_to(v_key, 'UTF8')), now(), auth.uid())
  on conflict (id) do update set key_hash = excluded.key_hash, rotated_at = now(), rotated_by = auth.uid();
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), current_user::text), 'UPDATE', 'email_outbox_keys', 'rotate', null,
          jsonb_build_object('rotated_at', now()));
  return v_key;
end;
$function$;

CREATE OR REPLACE FUNCTION public.rotate_scan_key()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin gera a chave da nota externa';
  end if;
  insert into public.external_scan_keys (id, key_hash, rotated_at, rotated_by)
  values (true, sha256(convert_to(v_key, 'UTF8')), now(), auth.uid())
  on conflict (id) do update set key_hash = excluded.key_hash, rotated_at = now(), rotated_by = auth.uid();
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), current_user::text), 'UPDATE', 'external_scan_keys', 'rotate', null,
          jsonb_build_object('rotated_at', now()));
  return v_key;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_area_manager(p_area uuid, p_manager uuid, p_reason text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_n integer := 0;
  v_r integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode trocar o gestor da área';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Informe o motivo da troca de gestor (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  perform private.op_set('app.area_manager', 'on', true);
  update public.business_areas
     set manager_id = p_manager, manager_change_reason = left(btrim(p_reason), 500)
   where id = p_area and manager_id is distinct from p_manager;
  perform private.op_set('app.area_manager', 'off', true);

  if p_manager is not null then
    perform private.op_set('app.owner_transfer', 'on', true);
    update public.vendors
       set business_owner_id = p_manager,
           owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
           owner_transferred_at = now()
     where area_id = p_area and business_owner_id is null;
    get diagnostics v_n = row_count;
    update public.vendor_risks r
       set risk_owner_id = p_manager,
           owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
           owner_transferred_at = now()
      from public.vendors v
     where v.id = r.vendor_id and v.area_id = p_area and r.risk_owner_id is null and r.status <> 'encerrado';
    get diagnostics v_r = row_count;
    perform private.op_set('app.owner_transfer', 'off', true);
  end if;
  return v_n + v_r;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_indicator_target(p_code text, p_target numeric, p_target_critical numeric, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dir text;
begin
  -- coalesce: sem perfil ativo, app_role() é nulo e "not (... and null)" não barraria.
  if not coalesce(public.has_mfa() and public.app_role() = 'admin', false) then
    raise exception 'Indicadores: só o admin (com MFA) muda a meta';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Indicadores: escreva o motivo da mudança (mínimo 10 caracteres)';
  end if;
  select direction into v_dir from public.indicator_targets where code = p_code;
  if v_dir is null then
    raise exception 'Indicadores: código % não existe', p_code;
  end if;
  if v_dir <> 'info' and p_target is null then
    raise exception 'Indicadores: informe a meta';
  end if;
  perform private.op_set('app.indicator_target', 'on', true);
  update public.indicator_targets
     set target = p_target, target_critical = p_target_critical, change_reason = btrim(p_reason),
         updated_by = auth.uid(), updated_at = now()
   where code = p_code;
  perform private.op_set('app.indicator_target', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.signup_allowlist_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.email := lower(btrim(new.email));
    new.used_at := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    if new.expires_at > now() + interval '7 days' then
      new.expires_at := now() + interval '7 days';
    end if;
    return new;
  end if;
  if old.used_at is null and new.used_at is not null
     and new.email = old.email and new.expires_at = old.expires_at and new.reason = old.reason
     and new.created_by is not distinct from old.created_by and new.created_at = old.created_at
     and private.trusted_backend() then
    return new;
  end if;
  raise exception 'Liberação de cadastro não pode ser alterada; apague e crie outra';
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_action_submit(p_action uuid, p_evidence text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  if coalesce(char_length(btrim(p_evidence)), 0) < 10 or char_length(p_evidence) > 2000 then
    raise exception 'Descreva a evidência (entre 10 e 2000 caracteres)';
  end if;
  perform private.op_set('app.portal', 'on', true);
  -- auth.uid() is the vendor user: the action guard then requires a staff
  -- validator who is not this person.
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence)
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform private.op_set('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform private.op_set('app.portal', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_action_submit(p_action uuid, p_evidence text, p_comment text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  if coalesce(char_length(btrim(p_evidence)), 0) < 10 or char_length(p_evidence) > 2000 then
    raise exception 'Descreva a evidência (entre 10 e 2000 caracteres)';
  end if;
  if char_length(coalesce(p_comment, '')) > 1000 then
    raise exception 'Observação muito longa (máximo 1000 caracteres)';
  end if;
  perform private.op_set('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence),
         evidence_comment = nullif(btrim(coalesce(p_comment, '')), '')
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform private.op_set('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform private.op_set('app.portal', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_contacts_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.email := lower(btrim(new.email));
  if tg_op = 'INSERT' then
    if (select is_demo from public.vendors where id = new.vendor_id) and new.email !~* '@example\.com$' then
      raise exception 'Contato de fornecedor de demonstração só aceita e-mail @example.com';
    end if;
    if exists (select 1 from public.profiles p join auth.users u on u.id = p.user_id where lower(u.email) = new.email) then
      raise exception 'Este e-mail é de um usuário interno; use outro e-mail para o fornecedor';
    end if;
    new.user_id := null;
    new.last_login_at := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    return new;
  end if;
  -- Identity fields never change; to change the e-mail, deactivate and add again.
  new.vendor_id  := old.vendor_id;
  new.email      := old.email;
  new.user_id    := case when coalesce(private.op_get('app.vendor_link'), 'off') = 'on' then new.user_id else old.user_id end;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if old.active and not new.active then
    new.deactivated_at := now();
  elsif not old.active and new.active then
    raise exception 'Contato desativado não volta; cadastre de novo';
  end if;
  return new;
end;
$function$;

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
    return new;
  end if;
  -- Only the triage fields may change after submission.
  if new.requester_id is distinct from old.requester_id or new.area_id <> old.area_id
     or new.vendor_name <> old.vendor_name or new.service_description <> old.service_description
     or new.business_need <> old.business_need then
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

CREATE OR REPLACE FUNCTION public.vendor_risks_block_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if coalesce(private.op_get('app.demo_purge'), 'off') = 'on' and old.is_demo then
    return old;
  end if;
  if private.trusted_backend() then
    return old; -- SQL Editor (database owner): trusted path, still in audit_log
  end if;
  raise exception 'Risco não é apagado: encerre com justificativa (status "encerrado")';
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_risks_close_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() or coalesce(private.op_get('app.risk_close'), 'off') = 'on' then
    return new; -- SQL Editor ou close_vendor_risk(): caminhos confiáveis, ainda na trilha
  end if;
  if new.status = 'encerrado' and (tg_op = 'INSERT' or old.status <> 'encerrado') then
    raise exception 'Para encerrar o risco use "Encerrar risco", com justificativa';
  end if;
  if tg_op = 'UPDATE' then
    new.closed_at        := old.closed_at;
    new.closed_by        := old.closed_by;
    new.closure_reason   := old.closure_reason;
    new.closure_evidence := old.closure_evidence;
  else
    new.closed_at := null; new.closed_by := null; new.closure_reason := null; new.closure_evidence := null;
  end if;
  return new;
end;
$function$;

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

CREATE OR REPLACE FUNCTION public.vendor_risks_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.status = 'aceito' and (tg_op = 'INSERT' or old.status <> 'aceito')
     and not private.trusted_backend()
     and coalesce(private.op_get('app.acceptance_ok'), 'off') <> 'on' then
    raise exception 'Risco só fica "aceito" com aceite formal aprovado por outra pessoa';
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_risks_inherit_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' and new.risk_owner_id is null then
    select business_owner_id into new.risk_owner_id from public.vendors where id = new.vendor_id;
  end if;

  if tg_op = 'UPDATE' and old.risk_owner_id is not null
     and new.risk_owner_id is distinct from old.risk_owner_id
     and not private.trusted_backend()
     and coalesce(private.op_get('app.owner_transfer'), 'off') <> 'on' then
    if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
       or new.owner_change_reason is not distinct from old.owner_change_reason then
      raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono do risco';
    end if;
    new.owner_transferred_at := null;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_risks_review_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.next_review_at := (now() at time zone 'America/Sao_Paulo')::date
                          + make_interval(months => public.risk_review_months(new.residual_likelihood * new.residual_impact));
    new.last_reviewed_at := null;
    new.last_reviewed_by := null;
    new.last_review_note := null;
    return new;
  end if;
  if not private.trusted_backend() and coalesce(private.op_get('app.risk_review'), 'off') <> 'on' then
    new.next_review_at   := old.next_review_at;
    new.last_reviewed_at := old.last_reviewed_at;
    new.last_reviewed_by := old.last_reviewed_by;
    new.last_review_note := old.last_review_note;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_session()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_c     public.vendor_contacts%rowtype;
begin
  if v_uid is null or exists (select 1 from public.profiles where user_id = v_uid) then
    return null;
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    -- First sign-in: the OTP proved the e-mail; link it to an active contact.
    select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
    if v_email is null then
      return null;
    end if;
    perform private.op_set('app.vendor_link', 'on', true);
    update public.vendor_contacts set user_id = v_uid
     where lower(email) = v_email and active and user_id is null;
    perform private.op_set('app.vendor_link', 'off', true);
    v_c := public.current_vendor_contact();
    if v_c.id is null then
      return null;
    end if;
  end if;
  update public.vendor_contacts set last_login_at = now()
   where id = v_c.id and (last_login_at is null or last_login_at < now() - interval '5 minutes');
  return jsonb_build_object(
    'contact', v_c.name,
    'vendor', (select name from public.vendors where id = v_c.vendor_id),
    'is_demo', (select is_demo from public.vendors where id = v_c.vendor_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_set_integration(p_answer text, p_scenarios text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  perform private.op_set('tprm.vendor_integration', 'on', true);
  perform private.op_set('tprm.vendor_integration_answer', p_answer, true);
  -- Scenarios declared by the vendor are added to the analyst's, never removed.
  update public.vendors
     set integration_scenarios = case when p_answer = 'sim'
           then (select coalesce(array_agg(distinct s), '{}') from unnest(integration_scenarios || coalesce(p_scenarios, '{}')) s)
           else integration_scenarios end
   where id = v_c.vendor_id;
  perform private.op_set('tprm.vendor_integration', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendors_business_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req     public.vendor_requests%rowtype;
  v_manager uuid;
begin
  -- Inherit area and owner from the request on creation.
  if tg_op = 'INSERT' and new.request_id is not null then
    select * into v_req from public.vendor_requests where id = new.request_id;
    new.area_id := coalesce(new.area_id, v_req.area_id);
    if new.business_owner_id is null and public.is_eligible_owner(v_req.requester_id) then
      new.business_owner_id := v_req.requester_id;
    end if;
  end if;

  -- Fallback: area manager.
  if new.area_id is not null then
    select manager_id into v_manager from public.business_areas where id = new.area_id;
  end if;
  if new.business_owner_id is null and v_manager is not null then
    new.business_owner_id := v_manager;
  end if;

  if new.business_owner_id is not null
     and (tg_op = 'INSERT' or new.business_owner_id is distinct from old.business_owner_id)
     and not public.is_eligible_owner(new.business_owner_id) then
    raise exception 'Dono de negócio precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;

  if tg_op = 'UPDATE' and new.business_owner_id is distinct from old.business_owner_id
     and new.business_owner_id is not null
     and not private.trusted_backend()
     and coalesce(private.op_get('app.owner_transfer'), 'off') <> 'on' then
    if old.business_owner_id is null then
      -- First owner: the area manager is the automatic rule; anyone else needs a reason.
      if new.business_owner_id is distinct from v_manager
         and (coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
              or new.owner_change_reason is not distinct from old.owner_change_reason) then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para definir o dono de negócio';
      end if;
    else
      if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
         or new.owner_change_reason is not distinct from old.owner_change_reason then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono de negócio';
      end if;
    end if;
    new.owner_transferred_at := null;
  end if;

  return new;
end;
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.vendors_critical_acceptance_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r record;
begin
  if new.is_critical and not old.is_critical then
    for v_r in
      select distinct a.risk_id from public.risk_acceptances a
        join public.vendor_risks r on r.id = a.risk_id
       where r.vendor_id = new.id and a.status in ('pendente', 'aprovado')
         and not ('committee' = any (a.required_levels))
    loop
      perform public.close_risk_acceptances(v_r.risk_id, 'invalidado',
        'Fornecedor passou a crítico: aceite exige o comitê');
      perform private.op_set('app.risk_review', 'on', true);
      update public.vendor_risks
         set status = 'aberto', response = 'tratar',
             next_review_at = (now() at time zone 'America/Sao_Paulo')::date
       where id = v_r.risk_id and status = 'aceito';
      perform private.op_set('app.risk_review', 'off', true);
    end loop;
  end if;
  return null;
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
    if new.next_review_at is distinct from old.next_review_at and new.tier is not distinct from old.tier then
      raise exception 'Ciclo de vida: a data da reavaliação é calculada pelo banco (tier e decisão) e não muda à mão';
    end if;
    if old.is_critical and not new.is_critical then
      raise exception 'Ciclo de vida: só CISO ou comitê desmarca fornecedor crítico';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendors_offboarding_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_open integer;
begin
  if new.status <> 'encerrado' or (tg_op = 'UPDATE' and old.status = 'encerrado') then
    return new;
  end if;
  if private.trusted_backend() then
    return new; -- SQL Editor (seed, correção): caminho confiável, ainda na trilha
  end if;
  if tg_op = 'INSERT' or old.status = 'ativo' then
    raise exception 'Encerramento do fornecedor: passe antes por "Em offboarding" (revogar acessos, devolver ou destruir dados)';
  end if;
  select count(*) into v_open
    from public.vendor_risks
   where vendor_id = new.id and status in ('aberto', 'em_tratamento');
  if v_open > 0 then
    raise exception 'Fornecedor com risco aberto não pode ser encerrado: trate % risco(s) antes (mitigar, aceite formal ou "Encerrar risco" com justificativa)', v_open;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendors_privacy_role_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_parent_role text;
begin
  if new.privacy_role is distinct from 'suboperador' then
    new.privacy_role_parent_id := null;
  end if;

  if new.privacy_role = 'nao_trata' and new.t_data_type in ('pessoal', 'sensivel') then
    raise exception 'Papel no tratamento: o tiering diz que o fornecedor trata dado pessoal, então ele não pode ser "não trata"';
  end if;
  if new.t_data_type = 'nenhum' and new.privacy_role in ('operador', 'suboperador', 'controlador', 'controlador_conjunto') then
    raise exception 'Papel no tratamento: o tiering diz "nenhum dado pessoal". Corrija o tipo de dado antes de definir o papel';
  end if;

  if new.privacy_role = 'suboperador' then
    if new.privacy_role_parent_id is null then
      raise exception 'Papel no tratamento: informe o operador que contratou este suboperador';
    end if;
    if new.privacy_role_parent_id = new.id then
      raise exception 'Papel no tratamento: o fornecedor não pode ser suboperador de si mesmo';
    end if;
    select privacy_role into v_parent_role from public.vendors where id = new.privacy_role_parent_id;
    if v_parent_role is null or v_parent_role not in ('operador', 'suboperador') then
      raise exception 'Papel no tratamento: o contratante do suboperador precisa estar cadastrado como operador';
    end if;
  end if;

  -- Changing the role records who and when; the reason is mandatory once a role exists.
  if tg_op = 'INSERT' or new.privacy_role is distinct from old.privacy_role
     or new.privacy_role_parent_id is distinct from old.privacy_role_parent_id then
    if tg_op = 'UPDATE' and old.privacy_role is not null and not private.trusted_backend()
       and coalesce(char_length(btrim(new.privacy_role_note)), 0) < 10 then
      raise exception 'Papel no tratamento: informe o motivo da mudança (mínimo 10 caracteres)';
    end if;
    if new.privacy_role is not null then
      new.privacy_role_by := auth.uid();
      new.privacy_role_at := now();
    else
      new.privacy_role_by := null;
      new.privacy_role_at := null;
    end if;
  end if;
  return new;
end;
$function$;

commit;
