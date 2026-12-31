-- 107: a ação do dono (itens 49, 53, 55, 85 e 100; regras R15 e R17). Só dados sintéticos.
-- O dono propõe ação e prazo, e o analista aprova. A ação interna aceita arquivo. A entrega parcial abre outra
-- ação para o que falta. O dono é avisado quando recebe um risco. Pode rodar mais de uma vez.

-- 1. Colunas novas.
alter table public.remediation_actions add column if not exists parent_id uuid references public.remediation_actions(id) on delete restrict;
alter table public.remediation_actions add column if not exists remaining_note text;
alter table public.remediation_actions drop constraint if exists remediation_actions_remaining_note_check;
alter table public.remediation_actions add constraint remediation_actions_remaining_note_check check (remaining_note is null or char_length(remaining_note) <= 180);
create index if not exists remediation_actions_parent_idx on public.remediation_actions (parent_id) where parent_id is not null;
grant update (remaining_note) on public.remediation_actions to authenticated;

alter table public.evidence_files alter column vendor_id drop not null;  -- arquivo de ação de risco sem fornecedor
drop policy if exists evidence_files_select_scoped on public.evidence_files;
create policy evidence_files_select_scoped on public.evidence_files for select to authenticated using (
  (select public.sees_all_vendors())
  or (vendor_id is not null and public.can_see_vendor(vendor_id))
  or ((select public.is_member()) and exists (select 1 from public.remediation_actions a where a.id = action_id)));

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada',
  'veto_fornecedor', 'aceite_recusado', 'decisao_recusada', 'ripd_devolvida', 'ripd_respondida', 'risco_novo',
  'proposta_acao', 'proposta_decidida'));

-- 2. Proposta do dono (R15). Tabela à parte: proposta não é ação, então não entra em prazo, plano nem indicador.
create table if not exists public.action_proposals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('acao', 'prazo')),
  risk_id uuid references public.vendor_risks(id) on delete restrict,
  action_id uuid references public.remediation_actions(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  due_date date not null,
  reason text not null check (char_length(reason) between 10 and 1000),
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada', 'retirada')),
  proposed_by uuid not null references auth.users(id) on delete restrict,
  proposed_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  check ((kind = 'acao' and risk_id is not null) or (kind = 'prazo' and action_id is not null)),
  check (decided_by is distinct from proposed_by or status = 'retirada')
);
create index if not exists action_proposals_risk_idx on public.action_proposals (risk_id);
create index if not exists action_proposals_action_idx on public.action_proposals (action_id);
create index if not exists action_proposals_proposed_by_idx on public.action_proposals (proposed_by);
create unique index if not exists action_proposals_one_due on public.action_proposals (action_id) where kind = 'prazo' and status = 'pendente';
alter table public.action_proposals enable row level security;
alter table public.action_proposals force row level security;
revoke all on public.action_proposals from public, anon, authenticated;
grant select on public.action_proposals to authenticated;
drop policy if exists action_proposals_select on public.action_proposals;
create policy action_proposals_select on public.action_proposals for select to authenticated using (
  (select public.is_member()) and (
    proposed_by = (select auth.uid())
    or (risk_id is not null and public.can_see_risk(risk_id))
    or (action_id is not null and exists (select 1 from public.remediation_actions a where a.id = action_id))));
drop trigger if exists action_proposals_audit on public.action_proposals;
create trigger action_proposals_audit after insert or update or delete on public.action_proposals for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.action_proposals;
create trigger zz_block_visitor_writes before insert or update or delete on public.action_proposals for each statement execute function public.block_visitor_writes();

create or replace function private.notify_proposal(p_id uuid) returns void
language sql security definer set search_path to '' as $function$
  -- Analistas ativos, menos quem propôs.
  select public.notify_user(p.user_id, a.vendor_id, 'proposta_acao',
           case x.kind when 'acao' then 'Ação proposta: ' else 'Prazo novo proposto: ' end || x.title,
           'Prazo ' || to_char(x.due_date, 'DD/MM/YYYY') || '. ' || x.reason, a.link, x.id)
    from public.action_proposals x
    cross join lateral (
      select coalesce(t.vendor_id, r.vendor_id) as vendor_id,
             case x.kind when 'acao' then '/painel/riscos/' || x.risk_id || '#propostas'
                         else private.action_link(coalesce(t.vendor_id, r.vendor_id), coalesce(x.risk_id, t.risk_id)) end as link
        from (select 1) z
        left join public.remediation_actions t on t.id = x.action_id
        left join public.vendor_risks r on r.id = x.risk_id) a
    join public.profiles p on p.role = 'analyst' and p.is_active and p.user_id <> x.proposed_by
   where x.id = p_id;
$function$;

create or replace function public.propose_action(p_risk uuid, p_title text, p_due date, p_reason text) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_r public.vendor_risks%rowtype;
  v_id uuid;
begin
  select * into v_r from public.vendor_risks where id = p_risk;
  if not coalesce(public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo') and v_r.risk_owner_id = auth.uid(), false) then
    raise exception 'Proposta: só o dono do risco propõe ação';
  end if;
  if v_r.status = 'encerrado' then
    raise exception 'Proposta: risco encerrado não recebe nova ação';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 200 then
    raise exception 'Proposta: escreva a ação, entre 3 e 200 caracteres';
  end if;
  if p_due is null or p_due < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Proposta: informe um prazo a partir de hoje';
  end if;
  if not public.reason_ok(p_reason, 10) or char_length(p_reason) > 1000 then
    raise exception 'Proposta: explique o motivo, com pelo menos 10 caracteres e duas palavras';
  end if;
  insert into public.action_proposals (kind, risk_id, title, due_date, reason, proposed_by)
  values ('acao', p_risk, btrim(p_title), p_due, btrim(p_reason), auth.uid()) returning id into v_id;
  perform private.notify_proposal(v_id);
  return v_id;
end;
$function$;

create or replace function private.check_new_due(p_action uuid, p_due date) returns void
language plpgsql security definer set search_path to '' as $function$
declare
  v_a public.remediation_actions%rowtype;
  v_sla date;
begin
  select * into v_a from public.remediation_actions where id = p_action;
  if v_a.id is null or v_a.status not in ('aberta', 'em_andamento') then
    raise exception 'Proposta: só ação aberta ou em andamento muda de prazo';
  end if;
  if v_a.acceptance_id is not null or v_a.screening_id is not null then
    raise exception 'Proposta: o prazo de uma condição é de quem a escreveu, no aceite ou no parecer, e não muda aqui';
  end if;
  if p_due is null or p_due < (now() at time zone 'America/Sao_Paulo')::date or p_due = v_a.due_date then
    raise exception 'Proposta: informe um prazo novo, a partir de hoje';
  end if;
  select f.due_date into v_sla from public.findings f where f.id = v_a.finding_id;
  if p_due > v_sla then
    raise exception 'Proposta: o prazo passa do prazo do achado (%); peça antes a prorrogação do achado', to_char(v_sla, 'DD/MM/YYYY');
  end if;
end;
$function$;

create or replace function public.propose_action_due(p_action uuid, p_due date, p_reason text) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_a public.remediation_actions%rowtype;
  v_id uuid;
begin
  select * into v_a from public.remediation_actions where id = p_action;
  if not coalesce(public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo') and v_a.owner_id = auth.uid(), false) then
    raise exception 'Proposta: só o responsável pela ação propõe outro prazo';
  end if;
  perform private.check_new_due(p_action, p_due);
  if not public.reason_ok(p_reason, 10) or char_length(p_reason) > 1000 then
    raise exception 'Proposta: explique o motivo, com pelo menos 10 caracteres e duas palavras';
  end if;
  if exists (select 1 from public.action_proposals where action_id = p_action and kind = 'prazo' and status = 'pendente') then
    raise exception 'Proposta: já existe um prazo proposto esperando o analista';
  end if;
  insert into public.action_proposals (kind, risk_id, action_id, title, due_date, reason, proposed_by)
  values ('prazo', v_a.risk_id, p_action, v_a.title, p_due, btrim(p_reason), auth.uid()) returning id into v_id;
  perform private.notify_proposal(v_id);
  return v_id;
end;
$function$;

create or replace function public.decide_action_proposal(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path to '' as $function$
declare
  v_x public.action_proposals%rowtype;
  v_action uuid;
  v_vendor uuid;
begin
  if not coalesce(public.has_mfa() and public.app_role() = 'analyst', false) then
    raise exception 'Proposta: só o analista decide';
  end if;
  select * into v_x from public.action_proposals where id = p_id for update;
  if v_x.id is null or v_x.status <> 'pendente' then
    raise exception 'Proposta: esta proposta já foi decidida ou retirada';
  end if;
  if v_x.proposed_by = auth.uid() then
    raise exception 'Proposta: quem propôs não decide a própria proposta';
  end if;
  if p_approve is null or (not p_approve and not public.reason_ok(p_note, 10)) then
    raise exception 'Proposta: escreva o motivo da recusa, com pelo menos 10 caracteres e duas palavras';
  end if;
  v_action := v_x.action_id;
  if p_approve and v_x.kind = 'acao' then
    if v_x.due_date < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Proposta: o prazo proposto já passou; recuse e peça outro';
    end if;
    insert into public.remediation_actions (risk_id, title, owner_party, owner_id, due_date)
    values (v_x.risk_id, v_x.title, 'interno', v_x.proposed_by, v_x.due_date) returning id into v_action;
  elsif p_approve then
    perform private.check_new_due(v_x.action_id, v_x.due_date);
    perform private.op_set('app.action_due', 'on', true);
    update public.remediation_actions set due_date = v_x.due_date where id = v_x.action_id;
    perform private.op_set('app.action_due', 'off', true);
  end if;
  update public.action_proposals
     set status = case when p_approve then 'aprovada' else 'recusada' end, action_id = v_action,
         decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_id;
  update public.notifications set read_at = now() where ref_id = p_id and kind = 'proposta_acao' and read_at is null;
  select coalesce((select a.vendor_id from public.remediation_actions a where a.id = v_action),
                  (select r.vendor_id from public.vendor_risks r where r.id = v_x.risk_id)) into v_vendor;
  perform public.notify_user(v_x.proposed_by, v_vendor, 'proposta_decidida',
            case when p_approve then 'Proposta aprovada: ' else 'Proposta recusada: ' end || v_x.title,
            case when p_approve then 'Vale o prazo ' || to_char(v_x.due_date, 'DD/MM/YYYY') || '.' else 'Motivo: ' || btrim(p_note) end,
            case v_x.kind when 'acao' then '/painel/riscos/' || v_x.risk_id || '#propostas'
                          else private.action_link(v_vendor, coalesce(v_x.risk_id, (select a.risk_id from public.remediation_actions a where a.id = v_action))) end, p_id);
end;
$function$;

create or replace function public.withdraw_action_proposal(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $function$
begin
  if not public.is_member() then
    raise exception 'Proposta: entre com o segundo fator para retirar';
  end if;
  update public.action_proposals set status = 'retirada', decided_by = auth.uid(), decided_at = now()
   where id = p_id and proposed_by = auth.uid() and status = 'pendente';
  if not found then
    raise exception 'Proposta: só quem propôs retira, e só enquanto espera decisão';
  end if;
  update public.notifications set read_at = now() where ref_id = p_id and kind = 'proposta_acao' and read_at is null;
end;
$function$;

-- 3. Arquivo na ação interna (item 53): equipe ou responsável, com a ação em aberto e fora do portal.
create or replace function private.can_attach_action_file(p_action uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select coalesce(public.has_mfa() and exists (
    select 1 from public.remediation_actions a
     where a.id = p_action and not a.visible_to_vendor and a.status in ('aberta', 'em_andamento')
       and (public.is_staff() or (a.owner_id = auth.uid() and public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo')))), false);
$function$;

-- 4. Guarda, avisos, leitura e envio de arquivo, portal.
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
    if coalesce(private.op_get('app.acceptance_condition'), 'off') <> 'on'
       and coalesce(private.op_get('app.action_rest'), 'off') <> 'on' then
      new.acceptance_id := null;
    end if;
    if coalesce(private.op_get('app.ripd_condition'), 'off') <> 'on'
       and coalesce(private.op_get('app.action_rest'), 'off') <> 'on' then  -- 106: só a conclusão da triagem liga
      new.screening_id := null;
    end if;
    -- 107 (R17): só a validação parcial liga a ação nova à original. O que falta mantém o prazo, mesmo vencido.
    if coalesce(private.op_get('app.action_rest'), 'off') <> 'on' then
      new.parent_id := null;
    end if;
    new.remaining_note := null;
    if not private.trusted_backend() and new.due_date < v_today and new.acceptance_id is null and new.parent_id is null then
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
  new.parent_id := old.parent_id;  -- 107
  if coalesce(private.op_get('app.action_due'), 'off') <> 'on' then  -- 107 (R15): o prazo só muda por proposta aprovada
    new.due_date := old.due_date;
  end if;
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
  if (new.evidence_note is distinct from old.evidence_note or new.remaining_note is distinct from old.remaining_note)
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
      -- 107 (R17): entrega parcial não fecha sem a ação do que falta.
      if old.remaining_note is not null and coalesce(private.op_get('app.action_rest'), 'off') <> 'on' then
        raise exception 'Entrega parcial: valide a parte entregue e abra a ação do que falta, ou devolva';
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
  if tg_op = 'UPDATE' and new.visible_to_vendor and not old.visible_to_vendor
     and exists (select 1 from public.evidence_files e where e.action_id = new.id and e.uploaded_via = 'app') then
    raise exception 'Ação com arquivo interno não pode ser mostrada ao fornecedor';  -- 107
  end if;
  if new.status = 'aguardando_validacao' and (tg_op = 'INSERT' or old.status <> 'aguardando_validacao') then
    new.submitted_via := case when coalesce(private.op_get('app.portal'), 'off') = 'on' then 'portal' else 'app' end;
  elsif tg_op = 'UPDATE' then
    new.submitted_via := old.submitted_via;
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
      perform public.notify_vendor(new.vendor_id, 'acao_validada', 'Evidência validada: ' || new.title, case when old.remaining_note is not null or coalesce(private.op_get('app.action_rest'), 'off') = 'on'
                                        then 'A parte entregue foi aceita. O que falta está em outra ação.' else 'Obrigado! Nada mais a fazer nesta ação.' end, new.id);
    elsif new.status = 'em_andamento' and old.status = 'aguardando_validacao' then
      -- 106: a ação interna devolvida avisa quem enviou.
      perform public.notify_user(old.submitted_by, new.vendor_id, 'acao_devolvida', 'Ação devolvida: ' || new.title,
                                 'Motivo: ' || new.validation_note, private.action_link(new.vendor_id, new.risk_id), new.id);
    elsif new.status = 'aguardando_validacao' and new.vendor_id is null then
      -- 106: sem fornecedor, quem criou pode ser o Encarregado, que não valida. Avisa os analistas, menos quem enviou e o dono.
      perform public.notify_user(p.user_id, null, 'evidencia_recebida', 'Evidência para validar: ' || new.title,
                                 case when new.remaining_note is not null then 'Entrega parcial, enviada internamente.' else 'Enviada internamente.' end, private.action_link(null, new.risk_id), new.id)
         from public.profiles p
        where p.role = 'analyst' and p.is_active and p.user_id is distinct from new.submitted_by and p.user_id is distinct from new.owner_id;
    elsif new.status = 'aguardando_validacao' then
      -- 103: ação de condição nasce na assinatura; quem valida é quem pediu o aceite.
      perform public.notify_user(coalesce((select x.requested_by from public.risk_acceptances x where x.id = new.acceptance_id), new.created_by), new.vendor_id, 'evidencia_recebida', 'Evidência para validar: ' || new.title,
                                 case when new.remaining_note is not null then 'Entrega parcial, enviada ' else 'Enviada ' end || case when new.submitted_via = 'portal' then 'pelo fornecedor' else 'internamente' end || '.',
                                 '/painel/fornecedores/' || new.vendor_id || '#plano', new.id);
    end if;
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_read_evidence(p_path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_q      record;
  v_vendor uuid;
  v_owner  uuid;
  v_c      public.vendor_contacts%rowtype;
begin
  select * into v_q from public.answer_evidence_path(p_path);
  if v_action is null and v_q.q_assessment is null then
    return false;
  end if;

  -- Fornecedor (e dono, no caso de ação) a que o arquivo pertence.
  if v_action is not null then
    select a.vendor_id, a.owner_id into v_vendor, v_owner from public.remediation_actions a where a.id = v_action;
  else
    select a.vendor_id into v_vendor from public.assessments a where a.id = v_q.q_assessment;
  end if;
  if v_vendor is null then
    -- 107: ação de risco sem fornecedor. Lê quem vê o risco, ou o dono da ação.
    return v_action is not null and coalesce(public.is_member() and (public.sees_all_vendors() or v_owner = auth.uid()
           or public.can_see_risk((select a.risk_id from public.remediation_actions a where a.id = v_action))), false);
  end if;

  -- Equipe interna: mesmo escopo das tabelas (040). Antes: qualquer membro.
  if public.is_member() then
    return public.sees_all_vendors()
        or public.can_see_vendor(v_vendor)
        or (v_owner is not null and v_owner = auth.uid());
  end if;

  -- Contato do fornecedor: só o próprio fornecedor (como na 023).
  v_c := public.current_vendor_contact();
  if v_c.id is null or v_c.vendor_id <> v_vendor then
    return false;
  end if;
  if v_action is not null then
    return exists (select 1 from public.remediation_actions a where a.id = v_action and a.visible_to_vendor);
  end if;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_upload_evidence(p_path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_q      record;
  v_a      public.assessments%rowtype;
  v_c      public.vendor_contacts%rowtype;
begin
  if v_action is not null and private.can_attach_action_file(v_action) then  -- 107: equipe ou dono, em ação interna
    return (select count(*) from storage.objects o where o.bucket_id = 'evidencias' and o.name like v_action::text || '/%') < 5;
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    return false;
  end if;
  if v_action is not null then
    return exists (
             select 1 from public.remediation_actions a
             where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor
               and a.status in ('aberta', 'em_andamento'))
       and (select count(*) from storage.objects o
             where o.bucket_id = 'evidencias' and o.name like v_action::text || '/%') < 5;
  end if;
  select * into v_q from public.answer_evidence_path(p_path);
  if v_q.q_assessment is null then
    return false;
  end if;
  v_a := public.contact_open_assessment(v_q.q_assessment);
  return v_a.id is not null
     and exists (select 1 from public.questionnaire_items i
                 where i.questionnaire_id = v_a.questionnaire_id and i.position = v_q.q_position)
     and (select count(*) from storage.objects o
           where o.bucket_id = 'evidencias'
             and o.name like 'q/' || v_a.id::text || '/' || v_q.q_position::text || '/%') < public.answer_file_limit(v_a.id, v_q.q_position);
end;
$function$;

CREATE OR REPLACE FUNCTION private.register_evidence_file(p_path text, p_name text, p_sha256 text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_action uuid := public.evidence_path_action(p_path);
  v_c      public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_obj    record;
  v_vendor uuid;
  v_id     uuid;
  v_internal boolean;
begin
  if v_uid is null or v_action is null then
    raise exception 'Envio de evidência inválido';
  end if;
  v_internal := private.can_attach_action_file(v_action);  -- 107
  if v_internal then
    select a.vendor_id into v_vendor from public.remediation_actions a where a.id = v_action;
  elsif v_c.id is null then
    raise exception 'Envio de evidência inválido';
  else
  select a.vendor_id into v_vendor from public.remediation_actions a
   where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor
     and a.status in ('aberta', 'em_andamento');
  if v_vendor is null then
    raise exception 'Ação inexistente ou já enviada';
  end if;
  end if;
  select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size,
         coalesce(o.owner_id, o.owner::text) as owner
    into v_obj
    from storage.objects o
   where o.bucket_id = 'evidencias' and o.name = p_path;
  if v_obj.owner is distinct from v_uid::text then
    raise exception 'Envio de evidência inválido';
  end if;
  if v_obj.mime not in ('application/pdf', 'image/png', 'image/jpeg') or v_obj.size not between 1 and 5242880 then
    raise exception 'Arquivo de evidência fora do padrão (PDF, PNG ou JPG até 5 MB)';
  end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Envio de evidência inválido';
  end if;
  insert into public.evidence_files (action_id, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by, uploaded_via)
  values (v_action, v_vendor, p_path,
          left(coalesce(nullif(btrim(regexp_replace(p_name, '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
          v_obj.mime, v_obj.size, p_sha256, v_uid, case when v_internal then 'app' else 'portal' end)
  returning id into v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_action_submit(p_action uuid, p_evidence text, p_comment text, p_remaining text)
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
  if nullif(btrim(p_remaining), '') is not null and (not public.reason_ok(p_remaining, 10) or char_length(p_remaining) > 180) then
    raise exception 'Descreva o que falta (entre 10 e 180 caracteres, com pelo menos duas palavras)';
  end if;
  perform private.op_set('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence),
         remaining_note = nullif(btrim(coalesce(p_remaining, '')), ''),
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

CREATE OR REPLACE FUNCTION public.vendor_action_open(p_action uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.remediation_actions%rowtype;
begin
  if v_c.id is null then
    return null;
  end if;
  select * into v_a from public.remediation_actions r
   where r.id = p_action and r.vendor_id = v_c.vendor_id and r.visible_to_vendor and r.status <> 'cancelada';
  if v_a.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_a.id, 'vendor', (select v.name from public.vendors v where v.id = v_c.vendor_id), 'contact', v_c.name,
    'title', v_a.title, 'due_date', v_a.due_date, 'status', v_a.status,
    'evidence_note', v_a.evidence_note, 'remaining_note', v_a.remaining_note, 'submitted_at', v_a.submitted_at, 'validated_at', v_a.validated_at,
    'return_note', case when v_a.status = 'em_andamento' then v_a.validation_note end,
    -- A pergunta que o fornecedor já viu e a resposta que ele mesmo deu. Achado manual volta nulo.
    'origin', (select jsonb_build_object('question', i.question, 'answer', f.answer, 'evidence_hint', i.evidence_hint)
                 from public.findings f
                 join public.assessments s on s.id = f.assessment_id and s.vendor_id = v_c.vendor_id
                 join public.questionnaire_items i on i.questionnaire_id = s.questionnaire_id and i.position = f.item_position
                where f.id = v_a.finding_id and f.vendor_id = v_c.vendor_id),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action_id', e.action_id, 'file_name', e.file_name,
                                          'size_bytes', e.size_bytes, 'sha256', e.sha256, 'created_at', e.created_at) order by e.created_at)
                         from public.evidence_files e
                        where e.action_id = v_a.id and e.vendor_id = v_c.vendor_id), '[]'::jsonb),
    -- Histórico tirado da trilha: só o tipo do passo, a data e, no envio pelo portal, o nome do contato.
    'history', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'at', h.at, 'by', h.quem, 'due_date', h.prazo) order by h.at desc, h.id desc)
      from (
        select l.id, l.at,
               case when l.action = 'INSERT' then 'pedida'
                    when l.after ->> 'status' is distinct from l.before ->> 'status' then
                      case l.after ->> 'status' when 'aguardando_validacao' then 'enviada' when 'concluida' then 'validada'
                           when 'em_andamento' then case when l.before ->> 'status' = 'aguardando_validacao' then 'devolvida' end end
                    when l.after ->> 'due_date' is distinct from l.before ->> 'due_date' then 'prazo' end as kind,
               case when l.after ->> 'submitted_via' = 'portal' and l.after ->> 'status' = 'aguardando_validacao'
                    then (select c.name from public.vendor_contacts c where c.user_id = l.actor_id and c.vendor_id = v_c.vendor_id limit 1) end as quem,
               l.after ->> 'due_date' as prazo
          from public.audit_log l
         where l.entity = 'remediation_actions' and l.entity_id = v_a.id::text and l.action in ('INSERT', 'UPDATE')) h
      where h.kind is not null), '[]'::jsonb));
end;
$function$;

create or replace function public.vendor_action_submit(p_action uuid, p_evidence text, p_comment text) returns void
language sql security definer set search_path to '' as $function$
  select public.vendor_action_submit(p_action, p_evidence, p_comment, null);
$function$;

-- 5. Entrega parcial (R17): valida a parte entregue e abre a ação do que falta, em um passo só.
create or replace function public.validate_action_partial(p_action uuid, p_checklist jsonb, p_note text, p_rest text, p_rest_due date) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_a public.remediation_actions%rowtype;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Só analista ou admin valida a ação';
  end if;
  select * into v_a from public.remediation_actions where id = p_action for update;
  if v_a.id is null or v_a.status <> 'aguardando_validacao' then
    raise exception 'Entrega parcial: a ação não está esperando validação';
  end if;
  if not public.reason_ok(p_rest, 10) or char_length(p_rest) > 180 then
    raise exception 'Entrega parcial: descreva o que falta, entre 10 e 180 caracteres';
  end if;
  if p_rest_due is distinct from v_a.due_date and p_rest_due is not null then
    if v_a.acceptance_id is not null or v_a.screening_id is not null then
      raise exception 'Entrega parcial: o que falta de uma condição mantém o prazo de quem a escreveu';
    end if;
    if p_rest_due < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Prazo da ação não pode estar no passado';
    end if;
  end if;
  perform private.op_set('app.action_rest', 'on', true);
  -- Antes de validar: com a ação do que falta em aberto, o achado não se encerra sozinho.
  insert into public.remediation_actions (parent_id, finding_id, risk_id, acceptance_id, screening_id, title, owner_party, owner_id, due_date)
  values (v_a.id, v_a.finding_id, v_a.risk_id, v_a.acceptance_id, v_a.screening_id, 'O que falta: ' || btrim(p_rest),
          v_a.owner_party, v_a.owner_id, coalesce(p_rest_due, v_a.due_date))
  returning id into v_id;
  update public.remediation_actions set status = 'concluida', validation_checklist = p_checklist, validation_note = btrim(p_note) where id = p_action;
  perform private.op_set('app.action_rest', 'off', true);
  return v_id;
end;
$function$;

-- 6. O dono é avisado quando recebe um risco (item 100). O fluxo do RIPD já avisa com o prazo e a condição.
create or replace function public.vendor_risks_owner_notify() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.risk_owner_id is null or new.status = 'encerrado' or private.trusted_backend()
     or new.risk_owner_id is not distinct from auth.uid()
     or (tg_op = 'INSERT' and new.source = 'privacidade') then
    return null;
  end if;
  if tg_op = 'INSERT' or new.risk_owner_id is distinct from old.risk_owner_id then
    perform public.notify_user(new.risk_owner_id, new.vendor_id, 'risco_novo', 'Risco novo em seu nome: ' || new.title,
              case when new.due_date is not null then 'Prazo do risco: ' || to_char(new.due_date, 'DD/MM/YYYY') || '. ' else '' end || 'Veja a nota e proponha o plano de ação.',
              '/painel/riscos/' || new.id, new.id);
  end if;
  return null;
end;
$function$;
drop trigger if exists vendor_risks_owner_notify on public.vendor_risks;
create trigger vendor_risks_owner_notify after insert or update of risk_owner_id on public.vendor_risks
  for each row execute function public.vendor_risks_owner_notify();

-- Último acesso do dono: só a data, e só para quem cobra ou decide. Sem prazo de alerta: ninguém definiu um.
create or replace function public.risk_owner_access(p_risk uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('last', (u.last_sign_in_at at time zone 'America/Sao_Paulo')::date)
    from public.vendor_risks r join auth.users u on u.id = r.risk_owner_id
   where r.id = p_risk and public.has_mfa() and public.app_role() in ('admin', 'analyst', 'ciso', 'committee', 'dpo');
$function$;

-- 7. O parecer guarda se a validação foi parcial, e os avisos novos (o risco_novo da 106 também) podem sair do e-mail.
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
    new.validation_checklist := jsonb_build_object('matches', true, 'readable', true, 'scope', true, 'at', now())
      || case when private.op_get('app.action_rest') = 'on' then '{"partial": true}'::jsonb else '{}'::jsonb end;  -- 107: diz se foi só a parte entregue
  else
    -- Checklist only changes together with the validation.
    new.validation_checklist := old.validation_checklist;
  end if;
  return new;
end;
$function$;

alter table public.email_preferences drop constraint if exists email_preferences_kinds_check;
alter table public.email_preferences add constraint email_preferences_kinds_check check (off_kinds <@ array[
  'aprovacao_pendente', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'acao_nova', 'acao_devolvida',
  'acao_validada', 'prazo_proximo', 'validade_proxima', 'risco_novo', 'proposta_acao', 'proposta_decidida']::text[]);
CREATE OR REPLACE FUNCTION public.set_email_preferences(p_off text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_off text[] := coalesce((select array_agg(distinct k order by k) from unnest(coalesce(p_off, '{}')) k), '{}');
begin
  if auth.uid() is null or not public.has_mfa() or not public.is_member() then
    raise exception using message = 'Entre com MFA para mudar os avisos por e-mail';
  end if;
  if public.app_role() in ('visitante', 'auditor') then
    raise exception using message = 'Conta só de leitura: os avisos por e-mail não mudam';
  end if;
  if not v_off <@ array['aprovacao_pendente', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco',
                        'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo', 'validade_proxima',
                        'risco_novo', 'proposta_acao', 'proposta_decidida']::text[] then
    raise exception using message = 'Tipo de aviso desconhecido';
  end if;
  insert into public.email_preferences (user_id, off_kinds, updated_at)
  values (auth.uid(), v_off, now())
  on conflict (user_id) do update
    set off_kinds = excluded.off_kinds, updated_at = now()
    where public.email_preferences.off_kinds is distinct from excluded.off_kinds;
end;
$function$;

revoke all on function private.notify_proposal(uuid), private.check_new_due(uuid, date), private.can_attach_action_file(uuid) from public, anon, authenticated;
revoke all on function public.vendor_risks_owner_notify() from public, anon, authenticated;
revoke all on function public.propose_action(uuid, text, date, text), public.propose_action_due(uuid, date, text),
  public.decide_action_proposal(uuid, boolean, text), public.withdraw_action_proposal(uuid),
  public.validate_action_partial(uuid, jsonb, text, text, date), public.risk_owner_access(uuid),
  public.vendor_action_submit(uuid, text, text, text) from public, anon;
grant execute on function public.propose_action(uuid, text, date, text), public.propose_action_due(uuid, date, text),
  public.decide_action_proposal(uuid, boolean, text), public.withdraw_action_proposal(uuid),
  public.validate_action_partial(uuid, jsonb, text, text, date), public.risk_owner_access(uuid),
  public.vendor_action_submit(uuid, text, text, text) to authenticated;
