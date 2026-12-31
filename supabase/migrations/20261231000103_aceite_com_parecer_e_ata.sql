-- 103: aceite de risco. Parecer do CISO antes do comitê (R10), participantes e ata do comitê (R11),
-- condição que vira ação (R15), aviso de recusa, quadro para quem assina e aviso de prova repetida.
-- Itens 20, 38, 42, 50, 70, 71, 73 e 107. Pode rodar mais de uma vez.

-- 1. Parecer do CISO: obrigatório no aceite de segurança acima do limite, sem poder de veto.
alter table public.risk_acceptances add column if not exists needs_ciso_opinion boolean not null default false;
comment on column public.risk_acceptances.needs_ciso_opinion is 'R10 (103): aceite de segurança acima do limite. Congelado no pedido; o comitê só aprova depois do parecer.';

create table if not exists public.acceptance_opinions (
  id            uuid primary key default gen_random_uuid(),
  acceptance_id uuid not null unique references public.risk_acceptances (id) on delete cascade,
  author_id     uuid not null references auth.users (id) on delete restrict,
  stance        text not null check (stance in ('favoravel', 'com_ressalvas', 'contrario')),
  opinion       text not null check (char_length(btrim(opinion)) between 20 and 2000),
  condition     text check (char_length(btrim(condition)) between 10 and 180),
  condition_due date,
  created_at    timestamptz not null default now(),
  check ((condition is null) = (condition_due is null))
);
comment on table public.acceptance_opinions is 'R10 (103): parecer do CISO no aceite. Só give_acceptance_opinion grava, uma vez por aceite. Não muda e não se apaga.';
create index if not exists acceptance_opinions_author_idx on public.acceptance_opinions (author_id);

create or replace function private.acceptance_opinions_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and coalesce(private.op_get('app.demo_purge'), 'off') = 'on' then
    return old;
  end if;
  raise exception 'O parecer do aceite não muda nem se apaga';
end;
$$;
revoke all on function private.acceptance_opinions_immutable() from public, anon, authenticated;
drop trigger if exists acceptance_opinions_immutable on public.acceptance_opinions;
create trigger acceptance_opinions_immutable before update or delete on public.acceptance_opinions
  for each row execute function private.acceptance_opinions_immutable();
drop trigger if exists acceptance_opinions_audit on public.acceptance_opinions;
create trigger acceptance_opinions_audit after insert or update or delete on public.acceptance_opinions
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.acceptance_opinions;
create trigger zz_block_visitor_writes before insert or update or delete on public.acceptance_opinions
  for each statement execute function public.block_visitor_writes();
alter table public.acceptance_opinions enable row level security;
alter table public.acceptance_opinions force row level security;
revoke all on public.acceptance_opinions from anon, authenticated;
grant select on public.acceptance_opinions to authenticated;
drop policy if exists acceptance_opinions_select on public.acceptance_opinions;
create policy acceptance_opinions_select on public.acceptance_opinions for select to authenticated
  using ((select public.sees_all_vendors()) or public.can_see_acceptance(acceptance_id));

-- 2. Assinatura do comitê com participantes e ata (R11), e condição com prazo em qualquer nível (R15).
alter table public.acceptance_approvals add column if not exists participants text check (char_length(participants) <= 500);
alter table public.acceptance_approvals add column if not exists minutes_ref text check (char_length(minutes_ref) <= 100);
alter table public.acceptance_approvals add column if not exists condition text check (char_length(btrim(condition)) between 10 and 180);
alter table public.acceptance_approvals add column if not exists condition_due date;
alter table public.acceptance_approvals drop constraint if exists acceptance_approvals_condition_pair;
alter table public.acceptance_approvals add constraint acceptance_approvals_condition_pair check ((condition is null) = (condition_due is null));

-- A ação que nasceu de uma condição aponta para o aceite.
alter table public.remediation_actions add column if not exists acceptance_id uuid references public.risk_acceptances (id) on delete cascade;
create index if not exists remediation_actions_acceptance_idx on public.remediation_actions (acceptance_id) where acceptance_id is not null;
comment on column public.remediation_actions.acceptance_id is '103 (R15): aceite cuja condição abriu esta ação. Só o fluxo do aceite preenche.';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada',
  'veto_fornecedor', 'aceite_recusado', 'decisao_recusada'));

create or replace function private.acceptance_condition_check(p_condition text, p_due date, p_valid_until date)
returns void language plpgsql stable set search_path = '' as $$
begin
  if p_condition is null and p_due is null then
    return;
  end if;
  if not public.reason_ok(p_condition, 10) or char_length(btrim(p_condition)) > 180 then
    raise exception 'Condição do aceite: escreva o que precisa ser feito, entre 10 e 180 caracteres';
  end if;
  if p_due is null or p_due < (now() at time zone 'America/Sao_Paulo')::date or p_due > p_valid_until then
    raise exception 'Condição do aceite: o prazo fica entre hoje e a validade do aceite';
  end if;
end;
$$;
revoke all on function private.acceptance_condition_check(text, date, date) from public, anon, authenticated;

create or replace function public.give_acceptance_opinion(
  p_acceptance uuid, p_stance text, p_opinion text, p_condition text default null, p_condition_due date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_a    public.risk_acceptances%rowtype;
  v_by   uuid;
  v_cond text := nullif(btrim(coalesce(p_condition, '')), '');
  v_id   uuid;
begin
  if not coalesce(public.has_mfa() and public.app_role() = 'ciso', false) then
    raise exception 'Só o CISO escreve o parecer do aceite';
  end if;
  select * into v_a from public.risk_acceptances where id = p_acceptance for update;
  if not found or v_a.status <> 'pendente' or not v_a.needs_ciso_opinion
     or v_a.valid_until < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Este aceite não espera parecer do CISO';
  end if;
  select created_by into v_by from public.vendor_risks where id = v_a.risk_id;
  if auth.uid() = v_a.requested_by or auth.uid() = v_by then
    raise exception 'Segregação de funções: quem registrou o risco ou pediu o aceite não dá o parecer';
  end if;
  if exists (select 1 from public.acceptance_opinions where acceptance_id = p_acceptance) then
    raise exception 'Este aceite já tem o parecer do CISO';
  end if;
  if p_stance is null or p_stance not in ('favoravel', 'com_ressalvas', 'contrario') then
    raise exception 'Escolha a posição do parecer: favorável, com ressalvas ou contrário';
  end if;
  if not public.reason_ok(p_opinion, 20) then
    raise exception 'Escreva o parecer do CISO com no mínimo 20 caracteres';
  end if;
  perform private.acceptance_condition_check(v_cond, p_condition_due, v_a.valid_until);
  insert into public.acceptance_opinions (acceptance_id, author_id, stance, opinion, condition, condition_due)
  values (p_acceptance, auth.uid(), p_stance, left(btrim(p_opinion), 2000), v_cond, p_condition_due)
  returning id into v_id;
  update public.notifications n set read_at = now()
   where n.kind = 'aprovacao_pendente' and n.ref_id = p_acceptance and n.read_at is null
     and exists (select 1 from public.profiles p where p.user_id = n.user_id and p.role = 'ciso');
  return v_id;
end;
$$;
revoke all on function public.give_acceptance_opinion(uuid, text, text, text, date) from public, anon;
grant execute on function public.give_acceptance_opinion(uuid, text, text, text, date) to authenticated;

-- 3. Pedido, assinatura, carta e avisos.
CREATE OR REPLACE FUNCTION public.risk_acceptances_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_risk     public.vendor_risks%rowtype;
  v_months   int;
  v_appetite smallint;
begin
  -- Internal status changes made by the approval flow.
  if tg_op = 'UPDATE' and coalesce(private.op_get('app.approval_flow'), 'off') = 'on' then
    if new.risk_id <> old.risk_id or new.justification <> old.justification
       or new.valid_until <> old.valid_until or new.required_levels <> old.required_levels
       or new.above_appetite <> old.above_appetite or new.needs_ciso_opinion <> old.needs_ciso_opinion then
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
  -- 097: aprovar o aceite de um risco encerrado reabriria o risco sem ninguém ver.
  if v_risk.status = 'encerrado' then
    raise exception 'Risco encerrado não recebe aceite';
  end if;
  if exists (select 1 from public.risk_closure_requests q where q.risk_id = new.risk_id and q.status = 'pendente') then
    raise exception 'Este risco tem pedido de encerramento esperando assinatura';
  end if;
  if v_risk.risk_owner_id is null then
    raise exception 'Defina o dono do risco antes de pedir o aceite';
  end if;
  v_appetite := public.appetite_for(v_risk.category);
  new.above_appetite := v_appetite is not null and v_risk.residual_score > v_appetite;

  new.required_levels := private.risk_required_levels(new.risk_id);  -- 097: a mesma alçada do encerramento
  -- 103 (R10): segurança acima do limite vai ao comitê com o parecer escrito do CISO.
  new.needs_ciso_opinion := v_risk.category = 'seguranca' and new.above_appetite
                            and 'committee' = any (new.required_levels) and not ('ciso' = any (new.required_levels));
  v_months := case when 'committee' = any (new.required_levels) then 3
                   when 'ciso' = any (new.required_levels) then 6 else 12 end;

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

  -- 103 (R11): uma pessoa assina pelo comitê, e registra quem participou e a ata.
  if new.level = 'committee' then
    new.participants := nullif(btrim(coalesce(new.participants, '')), '');
    new.minutes_ref := nullif(btrim(coalesce(new.minutes_ref, '')), '');
    if not public.reason_ok(new.participants, 5) then
      raise exception 'Informe quem participou da decisão do comitê (nomes ou cargos)';
    end if;
    if coalesce(char_length(new.minutes_ref), 0) < 3 then
      raise exception 'Informe a referência da ata do comitê (mínimo 3 caracteres)';
    end if;
  else
    new.participants := null;
    new.minutes_ref := null;
  end if;
  -- 103 (R10): sem o parecer, o comitê não aprova. Recusar pode: o parecer não é veto nem trava a recusa.
  if new.level = 'committee' and new.decision = 'aprovado' and v_acc.needs_ciso_opinion
     and not exists (select 1 from public.acceptance_opinions o where o.acceptance_id = v_acc.id) then
    raise exception 'Falta o parecer do CISO: o comitê só aprova este aceite depois dele';
  end if;
  -- 103 (R15): a condição só vale em quem aprova.
  new.condition := nullif(btrim(coalesce(new.condition, '')), '');
  if new.decision = 'rejeitado' then
    new.condition := null;
    new.condition_due := null;
  end if;
  perform private.acceptance_condition_check(new.condition, new.condition_due, v_acc.valid_until);

  new.approver_id := auth.uid();
  new.decided_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.write_acceptance_letter(p_acceptance uuid, p_backfill boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_a    public.risk_acceptances%rowtype;
  v_r    public.vendor_risks%rowtype;
  v_snap jsonb;
begin
  select * into v_a from public.risk_acceptances where id = p_acceptance;
  select * into v_r from public.vendor_risks where id = v_a.risk_id;

  v_snap := jsonb_build_object(
    'letter_version', 2,
    'generated_at', now(),
    'backfill', p_backfill,
    'risk', jsonb_build_object(
      'id', v_r.id, 'title', v_r.title, 'category', v_r.category, 'source', v_r.source, 'source_ref', v_r.source_ref,
      'vendor', (select jsonb_build_object('id', v.id, 'name', v.name, 'is_critical', v.is_critical)
                   from public.vendors v where v.id = v_r.vendor_id),
      'inherent', jsonb_build_object('likelihood', v_r.likelihood, 'impact', v_r.impact, 'score', v_r.likelihood * v_r.impact),
      'residual', jsonb_build_object('likelihood', v_r.residual_likelihood, 'impact', v_r.residual_impact,
                                     'score', v_r.residual_likelihood * v_r.residual_impact,
                                     'level', public.risk_level(v_r.residual_likelihood * v_r.residual_impact)),
      'existing_controls', v_r.existing_controls,
      'owner', (select p.display_name from public.profiles p where p.user_id = v_r.risk_owner_id)),
    'appetite', (select jsonb_build_object('max_residual', ap.max_residual, 'statement', ap.statement, 'approved_at', ap.decided_at)
                   from public.risk_appetite ap where ap.category = v_r.category and ap.status = 'vigente'),
    'acceptance', jsonb_build_object(
      'id', v_a.id, 'justification', v_a.justification, 'compensating_controls', v_a.compensating_controls,
      'valid_until', v_a.valid_until, 'required_levels', to_jsonb(v_a.required_levels), 'above_appetite', v_a.above_appetite,
      'requested_by', (select p.display_name from public.profiles p where p.user_id = v_a.requested_by),
      'requested_at', v_a.created_at),
    'ciso_opinion', (select jsonb_build_object('name', p.display_name, 'stance', o.stance, 'opinion', o.opinion, 'at', o.created_at,
                                               'condition', o.condition, 'condition_due', o.condition_due)
                       from public.acceptance_opinions o left join public.profiles p on p.user_id = o.author_id
                      where o.acceptance_id = v_a.id),  -- 103
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'level', s.level, 'name', p.display_name, 'role', p.role,
                     'decision', s.decision, 'note', s.note, 'signed_at', s.decided_at,
                     'participants', s.participants, 'minutes_ref', s.minutes_ref,  -- 103
                     'condition', s.condition, 'condition_due', s.condition_due) order by s.decided_at), '[]'::jsonb)
                   from public.acceptance_approvals s left join public.profiles p on p.user_id = s.approver_id
                   where s.acceptance_id = v_a.id));

  insert into public.risk_acceptance_letters (acceptance_id, snapshot, sha256)
  values (v_a.id, v_snap, encode(sha256(convert_to(v_snap::text, 'UTF8')), 'hex'))
  on conflict (acceptance_id) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION private.risk_acceptances_notify_approvers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_risk public.vendor_risks%rowtype;
  v_title text;
  v_body text;
begin
  if new.status <> 'pendente' or (tg_op = 'UPDATE' and old.status = 'pendente') then
    return null;
  end if;
  select * into v_risk from public.vendor_risks where id = new.risk_id;
  v_title := 'Aceite de risco para assinar: ' || private.vendor_name(v_risk.vendor_id);
  v_body := 'Risco "' || left(coalesce(v_risk.title, ''), 120) || '", válido até '
    || to_char(new.valid_until, 'DD/MM/YYYY') || '. A assinatura é feita na plataforma, com seu login.';
  if 'owner' = any (new.required_levels) and v_risk.risk_owner_id is distinct from new.requested_by
     and v_risk.risk_owner_id is distinct from v_risk.created_by then
    perform public.notify_user(v_risk.risk_owner_id, v_risk.vendor_id, 'aprovacao_pendente', v_title, v_body,
                               '/painel/riscos/aceites?id=' || new.id, new.id);
  end if;
  if 'ciso' = any (new.required_levels) then
    perform private.notify_approvers(array['ciso'], new.requested_by, v_risk.vendor_id, v_title, v_body,
                                     '/painel/riscos/aceites?id=' || new.id, new.id);
  end if;
  if 'committee' = any (new.required_levels) then
    perform private.notify_approvers(array['committee'], new.requested_by, v_risk.vendor_id, v_title, v_body,
                                     '/painel/riscos/aceites?id=' || new.id, new.id);
  end if;
  if new.needs_ciso_opinion then  -- 103 (R10)
    perform private.notify_approvers(array['ciso'], new.requested_by, v_risk.vendor_id, 'Parecer do CISO pedido: ' || v_risk.title,
      'O aceite deste risco de segurança passa do limite. O comitê só pode aprovar depois do seu parecer.',
      '/painel/riscos/aceites?id=' || new.id, new.id);
  end if;
  return null;
end;
$function$;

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
      raise exception 'Ação precisa de um achado ou risco existente';
    end if;
    new.due_date := coalesce(new.due_date, v_f_due, v_r_due);
    if new.due_date is null then
      raise exception 'Informe o prazo da ação';
    end if;
    -- 103 (R15): só o fluxo do aceite liga a ação a um aceite. A condição que já venceu nasce vencida, sem travar a assinatura.
    if coalesce(private.op_get('app.acceptance_condition'), 'off') <> 'on' then
      new.acceptance_id := null;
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
  else  -- 103: quem registrou a decisão recebe o motivo da recusa.
    perform public.notify_user(v_d.decided_by, v_d.vendor_id, 'decisao_recusada', 'Decisão recusada: ' || private.vendor_name(v_d.vendor_id),
      'Motivo: ' || left(v_note, 300) || ' Registre a decisão de novo, com o que mudou.',
      '/painel/avaliacoes/' || v_d.assessment_id, p_decision);
  end if;
end;
$function$;

-- 4. Com o aceite aprovado, cada condição vira ação interna do dono do risco. Risco sem fornecedor ainda
--    não recebe ação (remediation_actions exige fornecedor): a condição fica na assinatura e na carta.
create or replace function private.acceptance_conditions_to_actions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_r public.vendor_risks%rowtype;
begin
  if new.status <> 'aprovado' or old.status = 'aprovado' then
    return null;
  end if;
  select * into v_r from public.vendor_risks where id = new.risk_id;
  if v_r.vendor_id is null then
    return null;
  end if;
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
$$;
revoke all on function private.acceptance_conditions_to_actions() from public, anon, authenticated;
drop trigger if exists risk_acceptances_conditions_to_actions on public.risk_acceptances;
create trigger risk_acceptances_conditions_to_actions after update of status on public.risk_acceptances
  for each row execute function private.acceptance_conditions_to_actions();

-- 5. Recusa do aceite: quem pediu e o dono do risco recebem o motivo.
create or replace function private.acceptance_refused_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_r public.vendor_risks%rowtype;
begin
  if new.status <> 'rejeitado' or old.status = 'rejeitado' then
    return null;
  end if;
  select * into v_r from public.vendor_risks where id = new.risk_id;
  perform public.notify_user(u.id, v_r.vendor_id, 'aceite_recusado', 'Aceite recusado: ' || v_r.title,
            'Motivo: ' || left(coalesce(new.decision_note, 'não informado'), 300) || ' O risco segue aberto e precisa de tratamento ou de um pedido novo.',
            '/painel/riscos/aceites?id=' || new.id, new.id)
     from (select distinct x as id from unnest(array[new.requested_by, v_r.risk_owner_id]) x
            where x is not null and x is distinct from new.decided_by) u;
  return null;
end;
$$;
revoke all on function private.acceptance_refused_notice() from public, anon, authenticated;
drop trigger if exists risk_acceptances_refused_notice on public.risk_acceptances;
create trigger risk_acceptances_refused_notice after update of status on public.risk_acceptances
  for each row execute function private.acceptance_refused_notice();

-- 6. O que quem assina precisa ver: outros riscos abertos do fornecedor e o parecer do Encarregado.
create or replace function public.acceptance_context(p_acceptance uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_r public.vendor_risks%rowtype;
begin
  if not public.can_see_acceptance(p_acceptance) then
    return null;
  end if;
  select r.* into v_r from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where a.id = p_acceptance;
  return jsonb_build_object(
    'other_risks', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'category', o.category,
                             'residual', o.residual_score, 'status', o.status) order by o.residual_score desc, o.title), '[]')
                      from public.vendor_risks o
                     where o.vendor_id = v_r.vendor_id and o.id <> v_r.id and o.status <> 'encerrado'),
    -- O parecer do Encarregado só vai para quem já lê as triagens ou para o dono que assina este risco.
    'privacy_opinions', case when public.can_read_ripd_all() or v_r.risk_owner_id = auth.uid() then
        (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'activity', s.activity_name, 'result', s.result,
                  'opinion', s.dpo_opinion, 'at', s.concluded_at) order by s.concluded_at desc), '[]')
           from public.ripd_screenings s
          where s.status = 'concluida' and s.dpo_opinion is not null
            and (s.risk_id = v_r.id
                 or exists (select 1 from public.processing_activity_vendors l
                             where l.activity_id = s.activity_id and l.vendor_id = v_r.vendor_id and l.ended_at is null)))
      else '[]'::jsonb end);
end;
$$;
revoke all on function public.acceptance_context(uuid) from public, anon;
grant execute on function public.acceptance_context(uuid) to authenticated;

-- 7. A mesma prova (mesmo conteúdo de arquivo) em dois riscos: só avisa (item 38).
create or replace function private.risk_proofs()
returns table (risk_id uuid, action_id uuid, file_name text, sha256 text)
language sql stable security definer set search_path = '' as $$
  select a.risk_id, a.id, f.file_name, f.sha256
    from public.evidence_files f join public.remediation_actions a on a.id = f.action_id where a.risk_id is not null
  union
  select fr.risk_id, a.id, f.file_name, f.sha256
    from public.evidence_files f join public.remediation_actions a on a.id = f.action_id
    join public.finding_risks fr on fr.finding_id = a.finding_id
  union
  select c.risk_id, null::uuid, c.file_name, c.sha256 from public.risk_closure_files c;
$$;
revoke all on function private.risk_proofs() from public, anon, authenticated;

create or replace function public.shared_proofs(p_risks uuid[])
returns table (risk_id uuid, file_name text, other_risk_id uuid, other_title text)
language sql stable security definer set search_path = '' as $$
  with minhas as (select p.* from private.risk_proofs() p
                   where p.risk_id = any (p_risks[1:200]) and public.can_see_risk(p.risk_id)),
       -- A mesma ação pode tratar dois riscos de propósito: isso não é prova repetida.
       pares as (select distinct m.risk_id, m.file_name, o.risk_id as outro
                   from minhas m join private.risk_proofs() o
                     on o.sha256 = m.sha256 and o.risk_id <> m.risk_id and (o.action_id is null or o.action_id is distinct from m.action_id))
  select p.risk_id, p.file_name,
         case when public.can_see_risk(p.outro) then p.outro end,
         case when public.can_see_risk(p.outro) then (select r.title from public.vendor_risks r where r.id = p.outro) end
    from pares p;
$$;
revoke all on function public.shared_proofs(uuid[]) from public, anon;
grant execute on function public.shared_proofs(uuid[]) to authenticated;

-- 8. Pedidos que já esperam: marca os que precisam de parecer e avisa o CISO uma vez.
do $$
declare
  r record;
begin
  for r in
    select a.id, a.requested_by, k.vendor_id, k.title
      from public.risk_acceptances a join public.vendor_risks k on k.id = a.risk_id
     where a.status = 'pendente' and k.category = 'seguranca' and a.above_appetite
       and 'committee' = any (a.required_levels) and not a.needs_ciso_opinion
  loop
    update public.risk_acceptances set needs_ciso_opinion = true where id = r.id;
    perform private.notify_approvers(array['ciso'], r.requested_by, r.vendor_id, 'Parecer do CISO pedido: ' || r.title,
      'O aceite deste risco de segurança passa do limite. O comitê só pode aprovar depois do seu parecer.',
      '/painel/riscos/aceites?id=' || r.id, r.id);
  end loop;
end $$;
