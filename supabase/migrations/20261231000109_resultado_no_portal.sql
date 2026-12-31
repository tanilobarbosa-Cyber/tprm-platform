-- 109: o resultado no portal (itens 77, 78, 79 e 82; regra R16). Só dados sintéticos.
-- O fornecedor vê o resultado e o que falta corrigir, sem a nota nem o parecer interno. Pode contestar uma correção,
-- e o analista decide. Pode retirar um envio que ainda não foi analisado. Pode rodar mais de uma vez.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido', 'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada', 'veto_fornecedor', 'aceite_recusado', 'decisao_recusada', 'ripd_devolvida', 'ripd_respondida', 'risco_novo', 'proposta_acao', 'proposta_decidida', 'resultado_avaliacao', 'contestacao_recebida', 'contestacao_decidida'));
alter table public.action_submissions drop constraint if exists action_submissions_outcome_check;
alter table public.action_submissions add constraint action_submissions_outcome_check check (outcome in ('devolvida', 'aceita', 'aceita_parcial', 'cancelada', 'retirada'));

-- 1. O que a equipe pede, escrito para o fornecedor (78). Só na criação da ação.
alter table public.remediation_actions add column if not exists vendor_brief text;
alter table public.remediation_actions drop constraint if exists remediation_actions_vendor_brief_check;
alter table public.remediation_actions add constraint remediation_actions_vendor_brief_check check (char_length(vendor_brief) between 10 and 1000);
grant insert (vendor_brief) on public.remediation_actions to authenticated;

-- 2. Contestações (82). Só as funções gravam.
create table if not exists public.action_disputes (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references public.remediation_actions(id) on delete cascade,
  reason text not null check (char_length(reason) between 10 and 1000),
  status text not null default 'pendente' check (status in ('pendente', 'aceita', 'mantida', 'encerrada')),
  raised_by uuid not null references auth.users(id) on delete restrict,
  raised_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000)
);
create index if not exists action_disputes_action_idx on public.action_disputes (action_id);
create index if not exists action_disputes_raised_by_idx on public.action_disputes (raised_by);
create index if not exists action_disputes_decided_by_idx on public.action_disputes (decided_by);
create unique index if not exists action_disputes_one_open on public.action_disputes (action_id) where status = 'pendente';
alter table public.action_disputes enable row level security;
alter table public.action_disputes force row level security;
revoke all on public.action_disputes from public, anon, authenticated;
grant select on public.action_disputes to authenticated;
drop policy if exists action_disputes_select on public.action_disputes;
create policy action_disputes_select on public.action_disputes for select to authenticated using (
  (select public.is_member()) and exists (select 1 from public.remediation_actions a where a.id = action_id));
drop trigger if exists action_disputes_audit on public.action_disputes;
create trigger action_disputes_audit after insert or update or delete on public.action_disputes for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.action_disputes;
create trigger zz_block_visitor_writes before insert or update or delete on public.action_disputes for each statement execute function public.block_visitor_writes();

create or replace function private.last_dispute(p_action uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('status', d.status, 'reason', d.reason, 'raised_at', d.raised_at, 'decided_at', d.decided_at, 'decision_note', d.decision_note)
    from public.action_disputes d where d.action_id = p_action order by d.raised_at desc limit 1;
$function$;
create or replace function private.last_outcome(p_action uuid) returns text
language sql stable security definer set search_path to '' as $function$
  select s.outcome from public.action_submissions s where s.action_id = p_action order by s.n desc limit 1;
$function$;

-- 3. O resultado na língua do fornecedor (77, R16): sem nota, conceito, justificativa nem dizer que foi exceção.
create or replace function private.vendor_result(p_assessment uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
           'outcome', case d.verdict when 'aprovado' then 'aprovado' when 'vetado' then 'nao_aprovado' else 'condicoes' end,
           'decided_at', coalesce(d.approved_at, d.decided_at), 'valid_until', d.valid_until, 'current', d.status = 'vigente')
    from public.vendor_decisions d
   where d.assessment_id = p_assessment and d.status in ('vigente', 'substituida', 'vencida')
   order by (d.status = 'vigente') desc, d.decided_at desc limit 1;
$function$;
revoke all on function private.last_dispute(uuid), private.last_outcome(uuid), private.vendor_result(uuid) from public, anon, authenticated;

create or replace function private.vendor_decisions_tell_vendor() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.status = 'vigente' and (tg_op = 'INSERT' or old.status is distinct from 'vigente') then
    perform public.notify_vendor(new.vendor_id, 'resultado_avaliacao',
      case new.verdict when 'aprovado' then 'Avaliação concluída: aprovado' when 'vetado' then 'Avaliação concluída: não aprovado' else 'Avaliação concluída: aprovado com condições' end,
      'Veja no portal o resultado e o que falta corrigir.', new.assessment_id, 'resultado:' || new.id);
  end if;
  return null;
end;
$function$;
revoke all on function private.vendor_decisions_tell_vendor() from public, anon, authenticated;
drop trigger if exists vendor_decisions_tell_vendor on public.vendor_decisions;
create trigger vendor_decisions_tell_vendor after insert or update of status on public.vendor_decisions
  for each row execute function private.vendor_decisions_tell_vendor();

-- 4. O aviso abre a tela do assunto (79), também os que já existem.
CREATE OR REPLACE FUNCTION public.notify_vendor(p_vendor uuid, p_kind text, p_title text, p_body text, p_ref uuid, p_dedupe text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (contact_id, vendor_id, kind, title, body, link, ref_id, dedupe_key)
  select c.id, p_vendor, p_kind, left(p_title, 200), left(p_body, 500),
         -- 109 (item 79): o aviso abre a tela do assunto dele.
         case when exists (select 1 from public.assessments a where a.id = p_ref and a.vendor_id = p_vendor) then '/fornecedor/questionario/' || p_ref
              when exists (select 1 from public.remediation_actions r where r.id = p_ref and r.vendor_id = p_vendor) then '/fornecedor/acao/' || p_ref
              else '/fornecedor' end, p_ref, p_dedupe
  from public.vendor_contacts c
  where c.vendor_id = p_vendor and c.active
  on conflict do nothing;
$function$;

update public.notifications n
   set link = case when exists (select 1 from public.assessments a where a.id = n.ref_id and a.vendor_id = n.vendor_id) then '/fornecedor/questionario/' || n.ref_id
                   else '/fornecedor/acao/' || n.ref_id end
 where n.contact_id is not null and n.link = '/fornecedor' and n.ref_id is not null
   and (exists (select 1 from public.assessments a where a.id = n.ref_id and a.vendor_id = n.vendor_id)
        or exists (select 1 from public.remediation_actions r where r.id = n.ref_id and r.vendor_id = n.vendor_id));

-- 5. Contestar e retirar o envio (82).
create or replace function public.vendor_action_dispute(p_action uuid, p_reason text) returns void
language plpgsql security definer set search_path to '' as $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.remediation_actions%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  select * into v_a from public.remediation_actions
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor and status in ('aberta', 'em_andamento') for update;
  if v_a.id is null then
    raise exception 'Contestação: esta correção já foi enviada ou encerrada';
  end if;
  if not public.reason_ok(v_reason, 10) or char_length(v_reason) > 1000 then
    raise exception 'Contestação: explique o motivo, com pelo menos 10 caracteres e duas palavras';
  end if;
  if exists (select 1 from public.action_disputes where action_id = p_action and status = 'pendente') then
    raise exception 'Contestação: já existe uma esperando o analista';
  end if;
  if exists (select 1 from public.action_disputes where action_id = p_action and status = 'mantida'
              and lower(regexp_replace(btrim(reason), '\s+', ' ', 'g')) = lower(regexp_replace(v_reason, '\s+', ' ', 'g'))) then
    raise exception 'Contestação: este motivo já foi respondido; escreva o que há de novo';
  end if;
  insert into public.action_disputes (action_id, reason, raised_by) values (p_action, v_reason, auth.uid());
  perform public.notify_user(p.user_id, v_a.vendor_id, 'contestacao_recebida', 'Contestação do fornecedor: ' || v_a.title,
                             'Motivo: ' || v_reason, '/painel/fornecedores/' || v_a.vendor_id || '#plano', p_action)
     from public.profiles p where p.role = 'analyst' and p.is_active;
end;
$function$;

create or replace function public.decide_action_dispute(p_id uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path to '' as $function$
declare
  v_d public.action_disputes%rowtype;
  v_a public.remediation_actions%rowtype;
begin
  if not coalesce(public.has_mfa() and public.app_role() = 'analyst', false) then
    raise exception 'Contestação: só o analista decide';
  end if;
  -- Trava a ação antes da contestação, na mesma ordem do envio pelo portal.
  select a.* into v_a from public.remediation_actions a join public.action_disputes d on d.action_id = a.id where d.id = p_id for update of a;
  select * into v_d from public.action_disputes where id = p_id for update;
  if v_d.id is null or v_d.status <> 'pendente' then
    raise exception 'Contestação: esta contestação já foi decidida ou encerrada';
  end if;
  if p_accept is null or not public.reason_ok(p_note, 10) or char_length(p_note) > 900 then
    raise exception 'Contestação: escreva a resposta ao fornecedor, com pelo menos 10 caracteres e duas palavras';
  end if;
  update public.action_disputes
     set status = case when p_accept then 'aceita' else 'mantida' end, decided_by = auth.uid(), decided_at = now(), decision_note = btrim(p_note)
   where id = p_id;
  if p_accept then
    -- A correção sai do plano; o achado segue aberto, e o analista decide o que fazer com ele.
    update public.remediation_actions set status = 'cancelada', validation_note = 'Contestação do fornecedor aceita. ' || btrim(p_note) where id = v_a.id;
  end if;
  update public.notifications set read_at = now() where ref_id = v_a.id and kind = 'contestacao_recebida' and read_at is null;
  if v_a.visible_to_vendor then
    perform public.notify_vendor(v_a.vendor_id, 'contestacao_decidida',
      case when p_accept then 'Contestação aceita: ' else 'Contestação respondida, a correção continua: ' end || v_a.title, 'Resposta: ' || btrim(p_note), v_a.id);
  end if;
end;
$function$;

create or replace function public.vendor_action_withdraw(p_action uuid) returns void
language plpgsql security definer set search_path to '' as $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  perform private.op_set('app.vendor_withdraw', 'on', true);
  update public.remediation_actions set status = 'em_andamento'
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor and status = 'aguardando_validacao' and submitted_via = 'portal';
  if not found then
    perform private.op_set('app.vendor_withdraw', 'off', true);
    raise exception 'Este envio já foi analisado ou não pode ser retirado';
  end if;
  perform private.op_set('app.vendor_withdraw', 'off', true);
end;
$function$;
revoke all on function public.vendor_action_dispute(uuid, text), public.decide_action_dispute(uuid, boolean, text), public.vendor_action_withdraw(uuid) from public, anon;
grant execute on function public.vendor_action_dispute(uuid, text), public.decide_action_dispute(uuid, boolean, text), public.vendor_action_withdraw(uuid) to authenticated;

-- Quem envia a correção ou encerra a ação fecha a contestação que ainda esperava resposta.
create or replace function public.remediation_actions_close_dispute() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.status in ('aguardando_validacao', 'concluida', 'cancelada') and new.status is distinct from old.status then
    update public.action_disputes set status = 'encerrada', decided_at = now() where action_id = new.id and status = 'pendente';
    update public.notifications set read_at = now() where ref_id = new.id and kind = 'contestacao_recebida' and read_at is null;
  end if;
  return null;
end;
$function$;
revoke all on function public.remediation_actions_close_dispute() from public, anon, authenticated;
drop trigger if exists remediation_actions_close_dispute on public.remediation_actions;
create trigger remediation_actions_close_dispute after update of status on public.remediation_actions
  for each row execute function public.remediation_actions_close_dispute();

-- 6. A retirada passa pelo guarda, não avisa como devolução e não abre atalho para reenviar o texto devolvido.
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
    elsif new.status = 'em_andamento' and old.status = 'aguardando_validacao'
          and coalesce(private.op_get('app.vendor_withdraw'), 'off') = 'on' then
      null;  -- 109 (item 82): retirada pelo fornecedor, só por vendor_action_withdraw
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
    if new.visible_to_vendor and old.status = 'aguardando_validacao' and new.status = 'em_andamento'
       and coalesce(private.op_get('app.vendor_withdraw'), 'off') = 'on' then
      -- 109: o próprio fornecedor retirou o envio; não há mais o que validar.
      update public.notifications set read_at = now() where ref_id = new.id and kind = 'evidencia_recebida' and read_at is null;
    elsif new.visible_to_vendor and old.status = 'aguardando_validacao' and new.status = 'em_andamento' then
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

CREATE OR REPLACE FUNCTION public.remediation_actions_resubmit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_last public.action_submissions%rowtype;
begin
  if new.status = 'aguardando_validacao' and old.status <> 'aguardando_validacao' and not private.trusted_backend() then
    select * into v_last from public.action_submissions where action_id = new.id and outcome is distinct from 'retirada' order by n desc limit 1;
    -- 108 (item 86): o analista já recusou este texto. Espaço e maiúscula não contam como mudança.
    if v_last.outcome = 'devolvida'
       and lower(regexp_replace(btrim(new.evidence_note), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(v_last.evidence_note), '\s+', ' ', 'g')) then
      raise exception 'Este texto é igual ao que foi devolvido; escreva o que mudou desde então';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_log_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'aguardando_validacao' then
    insert into public.action_submissions (action_id, n, evidence_note, remaining_note, evidence_comment, submitted_by, submitted_via, submitted_at, file_ids)
    select new.id, coalesce((select max(s.n) from public.action_submissions s where s.action_id = new.id), 0) + 1,
           coalesce(new.evidence_note, ''), new.remaining_note, new.evidence_comment, new.submitted_by, new.submitted_via, coalesce(new.submitted_at, now()),
           coalesce((select array_agg(f.id order by f.created_at) from public.evidence_files f
                      where f.action_id = new.id
                        and not exists (select 1 from public.action_submissions s where s.action_id = new.id and f.id = any (s.file_ids))), '{}');
  elsif old.status = 'aguardando_validacao' then
    update public.action_submissions s
       set outcome = case when coalesce(private.op_get('app.vendor_withdraw'), 'off') = 'on' then 'retirada' else case new.status when 'em_andamento' then 'devolvida' when 'cancelada' then 'cancelada'
                                     else case when new.validation_checklist ->> 'partial' = 'true' then 'aceita_parcial' else 'aceita' end end end,
           decision_note = case when coalesce(private.op_get('app.vendor_withdraw'), 'off') <> 'on' then new.validation_note end, decided_by = auth.uid(), decided_at = now()
     where s.action_id = new.id and s.outcome is null
       and s.n = (select max(x.n) from public.action_submissions x where x.action_id = new.id);
  end if;
  return null;
end;
$function$;

-- 7. O que o portal mostra.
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
   where r.id = p_action and r.vendor_id = v_c.vendor_id and r.visible_to_vendor
     and (r.status <> 'cancelada' or exists (select 1 from public.action_disputes d where d.action_id = r.id and d.status = 'aceita'));  -- 109
  if v_a.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_a.id, 'vendor', (select v.name from public.vendors v where v.id = v_c.vendor_id), 'contact', v_c.name,
    'title', v_a.title, 'due_date', v_a.due_date, 'status', v_a.status,
    'evidence_note', v_a.evidence_note, 'remaining_note', v_a.remaining_note, 'submitted_at', v_a.submitted_at, 'validated_at', v_a.validated_at,
    'return_note', case when v_a.status = 'em_andamento' and private.last_outcome(v_a.id) = 'devolvida' then v_a.validation_note end,
    -- 109 (itens 78 e 82): a gravidade, o que a equipe pediu e a contestação. Nem o parecer nem o texto interno do achado.
    'severity', (select f.severity from public.findings f where f.id = v_a.finding_id), 'brief', v_a.vendor_brief,
    'dispute', private.last_dispute(v_a.id),
    -- A pergunta que o fornecedor já viu e a resposta que ele mesmo deu. Achado manual volta nulo.
    'origin', (select jsonb_build_object('question', i.question, 'answer', f.answer, 'evidence_hint', i.evidence_hint)
                 from public.findings f
                 join public.assessments s on s.id = f.assessment_id and s.vendor_id = v_c.vendor_id
                 join public.questionnaire_items i on i.questionnaire_id = s.questionnaire_id and i.position = f.item_position
                where f.id = v_a.finding_id and f.vendor_id = v_c.vendor_id),
    -- 108: cada entrega, com o texto e os arquivos dela. O motivo aparece só na devolução.
    'submissions', coalesce((select jsonb_agg(jsonb_build_object('n', x.n, 'evidence_note', x.evidence_note, 'remaining_note', x.remaining_note,
                                          'submitted_at', x.submitted_at, 'outcome', x.outcome, 'decided_at', x.decided_at,
                                          'return_note', case when x.outcome = 'devolvida' then x.decision_note end, 'file_ids', x.file_ids) order by x.n desc)
                         from public.action_submissions x where x.action_id = v_a.id), '[]'::jsonb),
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
                           when 'em_andamento' then case when l.before ->> 'status' = 'aguardando_validacao'
                                then case when l.actor_id::text = l.before ->> 'submitted_by' then 'retirada' else 'devolvida' end end
                           when 'cancelada' then 'cancelada' end
                    when l.after ->> 'due_date' is distinct from l.before ->> 'due_date' then 'prazo' end as kind,
               case when l.after ->> 'submitted_via' = 'portal' and l.after ->> 'status' = 'aguardando_validacao'
                    then (select c.name from public.vendor_contacts c where c.user_id = l.actor_id and c.vendor_id = v_c.vendor_id limit 1) end as quem,
               l.after ->> 'due_date' as prazo
          from public.audit_log l
         where l.entity = 'remediation_actions' and l.entity_id = v_a.id::text and l.action in ('INSERT', 'UPDATE')) h
      where h.kind is not null and (h.kind <> 'cancelada' or v_a.status = 'cancelada')), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'vendor', (select name from public.vendors where id = v_c.vendor_id),
    'contact', v_c.name,
    'questionnaires', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'name', q.name, 'status', a.status, 'due_date', a.due_date,
               'submitted_at', a.submitted_at,
               'answered', (select count(*) from public.assessment_answers x where x.assessment_id = a.id),
               'total', (select count(*) from public.questionnaire_items i where i.questionnaire_id = a.questionnaire_id),
               -- 083: devolvido pelo analista (076) e complemento aberto (081/082).
               'result', private.vendor_result(a.id),
               'returned', a.status in ('enviado', 'em_andamento') and a.return_reason is not null,
               'complement_positions', (select to_jsonb(c.positions) from public.assessment_complements c
                                         where c.assessment_id = a.id and c.status = 'aberto'
                                           and a.status in ('enviado', 'em_andamento')))
             order by a.due_date)
      from public.assessments a join public.questionnaires q on q.id = a.questionnaire_id
      where a.vendor_id = v_c.vendor_id and a.status in ('enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido')), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'title', r.title, 'due_date', r.due_date, 'status', r.status,
               'evidence_note', r.evidence_note, 'submitted_at', r.submitted_at, 'validated_at', r.validated_at,
               'severity', (select f.severity from public.findings f where f.id = r.finding_id), 'dispute', private.last_dispute(r.id),
               'return_note', case when r.status = 'em_andamento' and private.last_outcome(r.id) = 'devolvida' then r.validation_note end)
             order by r.due_date)
      from public.remediation_actions r
      where r.vendor_id = v_c.vendor_id and r.visible_to_vendor
        and (r.status <> 'cancelada' or exists (select 1 from public.action_disputes d where d.action_id = r.id and d.status = 'aceita'))), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_assessment_open(p_assessment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.assessments%rowtype;
  v_k public.assessment_complements%rowtype;
begin
  if v_c.id is null then
    return null;
  end if;
  select * into v_a from public.assessments a
   where a.id = p_assessment and a.vendor_id = v_c.vendor_id
     and a.status in ('enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido');
  if v_a.id is null then
    return null;
  end if;
  if v_a.first_opened_at is null and v_a.status in ('enviado', 'em_andamento') then
    update public.assessments set first_opened_at = now() where id = v_a.id;
  end if;
  v_k := private.open_complement(v_a.id);
  return jsonb_build_object(
    'id', v_a.id,
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'questionnaire', (select name from public.questionnaires where id = v_a.questionnaire_id),
    'contact_name', v_c.name,
    'due_date', v_a.due_date,
    'status', v_a.status,
    -- 076: motivo da última devolução, para o fornecedor saber o que corrigir.
    'return_reason', case when v_a.status in ('enviado', 'em_andamento') then v_a.return_reason end,
    'editable', v_a.status in ('enviado', 'em_andamento') and v_a.due_date >= current_date,
    -- 081: pedido de complemento aberto (só as perguntas dele podem mudar).
    'complement', case when v_k.id is not null and v_a.status in ('enviado', 'em_andamento') then jsonb_build_object(
                    'positions', to_jsonb(v_k.positions), 'reason', v_k.reason, 'requested_at', v_k.requested_at,
                    'requested_role', v_k.requested_role, 'due_before', v_k.due_before, 'due_after', v_k.due_after, 'notes', v_k.vendor_notes, 'position_notes', v_k.position_notes,
                    'missing', to_jsonb(public.complement_missing_positions(v_a.id))) end,
    -- 109 (item 77, R16): o resultado e o que falta corrigir. Sem a nota, a justificativa e o parecer.
    'result', private.vendor_result(v_a.id),
    'pending', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'due_date', r.due_date, 'status', r.status, 'severity', f.severity)
                                          order by array_position(array['critico', 'alto', 'medio', 'baixo'], f.severity), r.due_date), '[]'::jsonb)
                  from public.remediation_actions r join public.findings f on f.id = r.finding_id
                 where f.assessment_id = v_a.id and r.vendor_id = v_c.vendor_id and r.visible_to_vendor and r.status not in ('concluida', 'cancelada')),
    -- 109 (item 79): os complementos já fechados, com o que foi pedido, o que foi respondido e a mudança de prazo.
    'complements', (select coalesce(jsonb_agg(jsonb_build_object('positions', to_jsonb(k.positions), 'reason', k.reason, 'position_notes', k.position_notes,
                                                'notes', k.vendor_notes, 'requested_at', k.requested_at, 'closed_at', k.closed_at, 'status', k.status,
                                                'due_before', k.due_before, 'due_after', k.due_after) order by k.requested_at desc), '[]'::jsonb)
                      from public.assessment_complements k where k.assessment_id = v_a.id and k.status <> 'aberto'),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint, 'mandatory', i.mandatory_effect is not null,
                 'rationale', (select m.rationale from public.mandatory_controls m
                                where m.control_id = i.control_id and m.status = 'aprovado'
                                  and i.mandatory_effect is not null),
                 'na_allowed', public.item_accepts_na(v_a.id, i.position),
                 'gate_question', i.gate_question, 'detail_label', i.detail_label) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification,
                 'gate_answer', x.gate_answer, 'detail', x.detail)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id),
    'integration', public.vendor_integration(),
    'files', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'position', f.position, 'file_name', f.file_name, 'size_bytes', f.size_bytes,
                 'sha256', f.sha256, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
              from public.answer_evidence_files f where f.assessment_id = v_a.id)
  );
end;
$function$;
