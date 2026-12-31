-- 097: encerramento e nota do risco com segunda pessoa (regras R1 e R5, aprovadas em 30/12/2026).
--
-- R1. Encerrar um risco exige prova (arquivo ou referência escrita) e as mesmas assinaturas do aceite:
--     dono do risco; mais o CISO em risco alto; mais o comitê em risco crítico, fornecedor crítico ou
--     risco acima do apetite. Com pedido de queda aberto, não encerra. Risco encerrado não recebe ação
--     nem aceite novo.
-- R5. Risco que nasce abaixo da gravidade do achado, ou cuja nota cai para dentro do apetite, espera o
--     CISO ou o comitê. Até lá vale a nota mais alta. Residual menor que o inerente pede controle descrito,
--     e prazo novo não nasce no passado.
-- Pode rodar de novo sem efeito colateral. Nenhum risco existente muda.

-- 1. Alçada: uma regra só para o aceite e para o encerramento
create or replace function private.risk_required_levels(p_risk uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when r.residual_score >= 20 or coalesce(v.is_critical, false)
      or r.residual_score > coalesce(public.appetite_for(r.category), 25) then array['owner', 'committee']
    when r.residual_score >= 10 then array['owner', 'ciso']
    else array['owner'] end
  from public.vendor_risks r left join public.vendors v on v.id = r.vendor_id
  where r.id = p_risk;
$$;
revoke all on function private.risk_required_levels(uuid) from public, anon, authenticated;

-- 2. Pedido de encerramento e assinaturas
create table if not exists public.risk_closure_requests (
  id              uuid primary key default gen_random_uuid(),
  risk_id         uuid not null references public.vendor_risks (id) on delete cascade,
  reason          text not null check (char_length(reason) between 10 and 1000),
  evidence        text not null check (char_length(evidence) between 3 and 500),
  residual_score  smallint not null,
  required_levels text[] not null check (cardinality(required_levels) between 1 and 3
                                         and required_levels <@ array['owner', 'ciso', 'committee']),
  status          text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  requested_by    uuid not null references auth.users (id),
  requested_at    timestamptz not null default now(),
  decided_by      uuid references auth.users (id),
  decided_at      timestamptz,
  decision_note   text check (char_length(decision_note) <= 1000)
);
comment on table public.risk_closure_requests is 'R1 (097): pedido de encerramento do risco, com prova, pendente até a alçada assinar.';
create unique index if not exists risk_closure_requests_one_open on public.risk_closure_requests (risk_id) where status = 'pendente';

create table if not exists public.risk_closure_approvals (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.risk_closure_requests (id) on delete cascade,
  level       text not null check (level in ('owner', 'ciso', 'committee')),
  approver_id uuid not null references auth.users (id),
  decision    text not null check (decision in ('aprovado', 'rejeitado')),
  note        text check (char_length(note) <= 1000),
  decided_at  timestamptz not null default now(),
  constraint risk_closure_approvals_one_level unique (request_id, level),
  constraint risk_closure_approvals_one_person unique (request_id, approver_id)
);
comment on table public.risk_closure_approvals is 'R1 (097): assinatura de cada nível no encerramento do risco. Só decide_risk_closure grava.';

-- O arquivo enviado fica preso ao pedido em que entrou, mesmo que o pedido seja recusado.
alter table public.risk_closure_files add column if not exists request_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'risk_closure_files_request_id_fkey') then
    alter table public.risk_closure_files add constraint risk_closure_files_request_id_fkey
      foreign key (request_id) references public.risk_closure_requests (id) on delete restrict;
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['risk_closure_requests', 'risk_closure_approvals'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t || '_audit', t);
    execute format('drop trigger if exists zz_block_visitor_writes on public.%I', t);
    execute format('create trigger zz_block_visitor_writes before insert or update or delete on public.%I for each statement execute function public.block_visitor_writes()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
drop policy if exists risk_closure_requests_select on public.risk_closure_requests;
create policy risk_closure_requests_select on public.risk_closure_requests
  for select to authenticated using ((select public.sees_all_vendors()) or public.can_see_risk(risk_id));
drop policy if exists risk_closure_approvals_select on public.risk_closure_approvals;
create policy risk_closure_approvals_select on public.risk_closure_approvals
  for select to authenticated using (exists (select 1 from public.risk_closure_requests q where q.id = request_id));

-- Assinatura não muda nem some (só sai junto com o risco, na limpeza da demonstração).
create or replace function public.risk_closure_approvals_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(private.op_get('app.demo_purge'), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Assinatura de encerramento não pode ser alterada nem apagada';
end;
$$;
drop trigger if exists risk_closure_approvals_no_change on public.risk_closure_approvals;
create trigger risk_closure_approvals_no_change before update or delete on public.risk_closure_approvals
  for each row execute function public.risk_closure_approvals_immutable();

-- Aviso a quem assina
create or replace function private.notify_risk_closure(p_request uuid, p_levels text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q     public.risk_closure_requests%rowtype;
  v_r     public.vendor_risks%rowtype;
  v_title text;
  v_body  text;
  v_link  text;
begin
  select * into v_q from public.risk_closure_requests where id = p_request;
  select * into v_r from public.vendor_risks where id = v_q.risk_id;
  v_title := 'Encerramento de risco para assinar' || case when v_r.vendor_id is null then '' else ': ' || private.vendor_name(v_r.vendor_id) end;
  v_body := 'Risco "' || left(v_r.title, 120) || '": pedido para encerrar, com prova. A assinatura é feita na plataforma, com seu login.';
  v_link := '/painel/riscos/' || v_r.id || '#decidir';
  if 'owner' = any (p_levels) then
    perform public.notify_user(v_r.risk_owner_id, v_r.vendor_id, 'aprovacao_pendente', v_title, v_body, v_link, p_request);
  end if;
  if 'ciso' = any (p_levels) then
    perform private.notify_approvers(array['ciso'], v_q.requested_by, v_r.vendor_id, v_title, v_body, v_link, p_request);
  end if;
  if 'committee' = any (p_levels) then
    perform private.notify_approvers(array['committee'], v_q.requested_by, v_r.vendor_id, v_title, v_body, v_link, p_request);
  end if;
end;
$$;
revoke all on function private.notify_risk_closure(uuid, text[]) from public, anon, authenticated;
drop trigger if exists risk_closure_requests_close_notices on public.risk_closure_requests;
create trigger risk_closure_requests_close_notices after update of status on public.risk_closure_requests
  for each row execute function private.close_approval_notices();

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

-- 3. "Encerrar risco" passa a registrar o pedido
CREATE OR REPLACE FUNCTION private.close_vendor_risk(p_risk uuid, p_reason text, p_evidence text DEFAULT NULL::text, p_file_path text DEFAULT NULL::text, p_file_name text DEFAULT NULL::text, p_sha256 text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r             public.vendor_risks%rowtype;
  v_levels        text[];
  v_id            uuid;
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

  select * into v_r from public.vendor_risks where id = p_risk for update;
  if not found or v_r.status = 'encerrado' then
    raise exception 'Este risco não pode ser encerrado';
  end if;
  if exists (select 1 from public.risk_review_requests where risk_id = p_risk and status = 'pendente') then
    raise exception 'Este risco tem pedido de queda da nota em aberto: decida a queda antes de encerrar';
  end if;
  if exists (select 1 from public.risk_closure_requests where risk_id = p_risk and status = 'pendente') then
    raise exception 'Este risco já tem pedido de encerramento esperando assinatura';
  end if;
  if v_r.risk_owner_id is null then
    raise exception 'Defina o dono do risco antes de pedir o encerramento';
  end if;
  if v_r.risk_owner_id = auth.uid() or v_r.risk_owner_id is not distinct from v_r.created_by then
    raise exception 'O dono deste risco é quem registrou o risco ou pede o encerramento: troque o dono antes, para outra pessoa assinar';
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

  if not v_has_file and not public.reason_ok(v_evidence, 10) then
    raise exception 'Informe a evidência do encerramento: anexe o arquivo ou escreva a referência, com pelo menos 10 caracteres (ex.: certificado de destruição dos dados nº 123)';
  end if;

  v_levels := private.risk_required_levels(p_risk);
  insert into public.risk_closure_requests (risk_id, reason, evidence, residual_score, required_levels, requested_by)
  values (p_risk, left(btrim(p_reason), 1000), coalesce(v_evidence, 'Arquivo anexado'), v_r.residual_score, v_levels, auth.uid())
  returning id into v_id;

  if v_has_file then
    insert into public.risk_closure_files (risk_id, request_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
    values (p_risk, v_id, p_file_path,
            left(coalesce(nullif(btrim(regexp_replace(coalesce(p_file_name, ''), '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
            v_obj.mime, v_obj.size, p_sha256, auth.uid());
  end if;

  perform private.notify_risk_closure(v_id, v_levels);
end;
$function$;
comment on function private.close_vendor_risk(uuid, text, text, text, text, text) is
  '097: registra o pedido de encerramento. O risco só fecha em decide_risk_closure, com todas as assinaturas.';

-- 4. Assinar ou recusar o encerramento
create or replace function public.decide_risk_closure(p_request uuid, p_level text, p_approve boolean, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q      public.risk_closure_requests%rowtype;
  v_r      public.vendor_risks%rowtype;
  v_levels text[];
  v_new    text[];
  v_note   text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  if not public.is_member() then
    raise exception 'Encerramento de risco: entre com seu usuário e o segundo fator para assinar';
  end if;
  select * into v_q from public.risk_closure_requests where id = p_request for update;
  if not found or not public.can_see_risk(v_q.risk_id) or v_q.status <> 'pendente' then
    raise exception 'Encerramento de risco: o pedido não existe ou já foi decidido';
  end if;
  select * into v_r from public.vendor_risks where id = v_q.risk_id for update;
  if auth.uid() = v_q.requested_by or auth.uid() is not distinct from v_r.created_by then
    raise exception 'Segregação de funções: quem registrou o risco ou pediu o encerramento não assina';
  end if;

  -- Se a alçada subiu depois do pedido (ex.: o fornecedor virou crítico), o nível novo entra.
  v_levels := v_q.required_levels;
  v_new := array(select l from unnest(private.risk_required_levels(v_q.risk_id)) as l where not l = any (v_levels));
  if cardinality(v_new) > 0 then
    v_levels := v_levels || v_new;
    update public.risk_closure_requests set required_levels = v_levels where id = p_request;
    perform private.notify_risk_closure(p_request, v_new);
  end if;

  if p_level is null or not (p_level = any (v_levels)) then
    raise exception 'Encerramento de risco: este nível de assinatura não é exigido aqui';
  end if;
  if (p_level = 'owner' and auth.uid() is distinct from v_r.risk_owner_id)
     or (p_level in ('ciso', 'committee') and public.app_role() is distinct from p_level) then
    raise exception 'Encerramento de risco: esta assinatura é de outra pessoa';
  end if;
  if exists (select 1 from public.risk_closure_approvals where request_id = p_request and (level = p_level or approver_id = auth.uid())) then
    raise exception 'Encerramento de risco: este nível já foi assinado, e ninguém assina dois níveis';
  end if;
  if p_approve is null or (not p_approve and not public.reason_ok(v_note, 10)) then
    raise exception 'Encerramento de risco: para recusar, escreva o motivo (mínimo 10 caracteres e duas palavras diferentes)';
  end if;

  insert into public.risk_closure_approvals (request_id, level, approver_id, decision, note)
  values (p_request, p_level, auth.uid(), case when p_approve then 'aprovado' else 'rejeitado' end, v_note);

  if not p_approve then
    update public.risk_closure_requests
       set status = 'recusado', decided_by = auth.uid(), decided_at = now(), decision_note = v_note
     where id = p_request;
    perform public.notify_user(v_q.requested_by, v_r.vendor_id, 'revisar_risco', 'Encerramento de risco recusado',
      'Risco "' || left(v_r.title, 120) || '": ' || left(v_note, 300), '/painel/riscos/' || v_r.id, p_request);
    return 'recusado';
  end if;
  if exists (select 1 from unnest(v_levels) as l
              where not exists (select 1 from public.risk_closure_approvals a where a.request_id = p_request and a.level = l)) then
    return 'pendente';
  end if;

  update public.risk_closure_requests
     set status = 'aprovado', decided_by = auth.uid(), decided_at = now(), decision_note = v_note
   where id = p_request;
  perform private.op_set('app.risk_close', 'on', true);
  update public.vendor_risks
     set status = 'encerrado', closed_at = now(), closed_by = v_q.requested_by,
         closure_reason = v_q.reason, closure_evidence = v_q.evidence
   where id = v_q.risk_id;
  perform private.op_set('app.risk_close', 'off', true);
  perform public.close_risk_acceptances(v_q.risk_id, 'invalidado', 'Risco encerrado: ' || left(v_q.reason, 270));
  return 'encerrado';
end;
$$;
revoke all on function public.decide_risk_closure(uuid, text, boolean, text) from public, anon;
grant execute on function public.decide_risk_closure(uuid, text, boolean, text) to authenticated;

create or replace function public.cancel_risk_closure(p_request uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Encerramento de risco: só analista ou admin cancela o pedido';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Encerramento de risco: escreva o motivo do cancelamento (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  update public.risk_closure_requests
     set status = 'cancelado', decided_by = auth.uid(), decided_at = now(), decision_note = left(btrim(p_reason), 1000)
   where id = p_request and status = 'pendente';
  if not found then
    raise exception 'Encerramento de risco: o pedido não existe ou já foi decidido';
  end if;
end;
$$;
revoke all on function public.cancel_risk_closure(uuid, text) from public, anon;
grant execute on function public.cancel_risk_closure(uuid, text) to authenticated;

-- O que espera a assinatura de quem pergunta (mesma forma de my_pending_approvals)
create or replace function public.my_pending_risk_closures()
returns table (request_id uuid, level text, risk_id uuid, vendor_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, l.level, r.id, r.vendor_id
    from public.risk_closure_requests q
    join public.vendor_risks r on r.id = q.risk_id
   cross join lateral (select distinct x as level from unnest(q.required_levels || private.risk_required_levels(r.id)) as x) l
   where public.is_member() and q.status = 'pendente'
     and auth.uid() is distinct from q.requested_by and auth.uid() is distinct from r.created_by
     and not exists (select 1 from public.risk_closure_approvals a
                      where a.request_id = q.id and (a.level = l.level or a.approver_id = auth.uid()))
     and ((l.level = 'owner' and r.risk_owner_id = auth.uid())
          or (l.level in ('ciso', 'committee') and public.app_role() = l.level));
$$;
revoke all on function public.my_pending_risk_closures() from public, anon;
grant execute on function public.my_pending_risk_closures() to authenticated;

-- 5. Risco encerrado não recebe ação nova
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

-- 6. Nota que cai para dentro do apetite
create or replace function private.enters_appetite(p_cat_before text, p_before int, p_cat_after text, p_after int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_after < p_before
     and coalesce(p_before > public.appetite_for(p_cat_before), false)
     and coalesce(p_after <= public.appetite_for(p_cat_after), false);
$$;
revoke all on function private.enters_appetite(text, int, text, int) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.review_risk(p_risk uuid, p_res_likelihood integer, p_res_impact integer, p_tgt_likelihood integer, p_tgt_impact integer, p_tgt_date date, p_note text, p_likelihood integer DEFAULT NULL::integer, p_impact integer DEFAULT NULL::integer, p_category text DEFAULT NULL::text, p_response text DEFAULT NULL::text)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r   public.vendor_risks%rowtype;
  v_l   int;
  v_i   int;
  v_cat text;
  v_rsp text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin revisa o risco';
  end if;
  if coalesce(char_length(btrim(p_note)), 0) < 10 then
    raise exception 'Informe o que mudou na revisão (mínimo 10 caracteres)';
  end if;
  if (p_tgt_likelihood is null) <> (p_tgt_impact is null) then
    raise exception 'Informe probabilidade e impacto do risco alvo';
  end if;
  select * into v_r from public.vendor_risks where id = p_risk;
  if not found or v_r.status = 'encerrado' or (v_r.vendor_id is not null and not public.can_see_vendor(v_r.vendor_id)) then
    raise exception 'Este risco não pode ser revisado';
  end if;
  v_l := coalesce(p_likelihood, v_r.likelihood);
  v_i := coalesce(p_impact, v_r.impact);
  v_cat := coalesce(p_category, v_r.category);
  v_rsp := coalesce(p_response, v_r.response);
  -- Aceitar o risco tem fluxo próprio (risk_acceptances, com alçada): a revisão não troca para 'aceitar'.
  if v_rsp = 'aceitar' and v_r.response <> 'aceitar' then
    raise exception 'Revisão de risco: para aceitar o risco use o fluxo de aceite (com alçada)';
  end if;
  if p_res_likelihood > v_l or p_res_impact > v_i then
    raise exception 'Revisão de risco: o residual não pode ser maior que o inerente';
  end if;

  -- 097 (R1): quem assina o encerramento assina a nota que viu.
  if exists (select 1 from public.risk_closure_requests where risk_id = p_risk and status = 'pendente') then
    raise exception 'Este risco tem pedido de encerramento esperando assinatura';
  end if;

  -- 072 (G-04): compara com a linha de base (pico desde a última aprovação), não só com o valor atual,
  -- e troca de categoria com residual acima do apetite ou com aceite aberto também pede CISO ou comitê.
  if public.risk_big_drop(v_r.residual_likelihood * v_r.residual_impact, p_res_likelihood * p_res_impact)
     or public.risk_big_drop(v_r.likelihood * v_r.impact, v_l * v_i)
     or public.risk_big_drop(coalesce(v_r.residual_baseline, v_r.residual_likelihood * v_r.residual_impact), p_res_likelihood * p_res_impact)
     or public.risk_big_drop(coalesce(v_r.inherent_baseline, v_r.likelihood * v_r.impact), v_l * v_i)
     -- 097 (R5): a queda que põe o risco dentro do apetite também pede a segunda pessoa, qualquer que seja o tamanho.
     or private.enters_appetite(v_r.category, v_r.residual_likelihood * v_r.residual_impact, v_cat, p_res_likelihood * p_res_impact)
     or (v_cat is distinct from v_r.category and (
           v_r.residual_likelihood * v_r.residual_impact > coalesce(public.appetite_for(v_r.category), 0)
           or exists (select 1 from public.risk_acceptances ra where ra.risk_id = p_risk and ra.status in ('pendente', 'aprovado')))) then
    if exists (select 1 from public.risk_review_requests where risk_id = p_risk and status = 'pendente') then
      raise exception 'Revisão de risco: já existe um pedido de queda aguardando CISO ou comitê';
    end if;
    insert into public.risk_review_requests (risk_id, likelihood, impact, res_likelihood, res_impact, tgt_likelihood, tgt_impact,
                                             tgt_date, category, response, before_inherent, before_residual, note, requested_by)
    values (p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact, p_tgt_date, v_cat, v_rsp,
            v_r.likelihood * v_r.impact, v_r.residual_likelihood * v_r.residual_impact, left(btrim(p_note), 1000), auth.uid());
    return null;  -- pendente: nada muda até a segunda pessoa aprovar
  end if;

  return public.risk_review_apply(p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact,
                                  p_tgt_date, v_cat, v_rsp, p_note, auth.uid());
end;
$function$;

-- O aviso abre a ficha do risco, que existe também para risco sem fornecedor.
CREATE OR REPLACE FUNCTION private.risk_review_requests_notify_approvers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid;
  v_title text;
begin
  if tg_op <> 'INSERT' or new.status <> 'pendente' then
    return null;
  end if;
  select vendor_id, title into v_vendor, v_title from public.vendor_risks where id = new.risk_id;
  perform private.notify_approvers(array['ciso', 'committee'], new.requested_by, v_vendor,
    'Queda de risco para aprovar' || case when v_vendor is null then '' else ': ' || private.vendor_name(v_vendor) end,
    'Risco "' || left(coalesce(v_title, ''), 120) || '": pedido para baixar o risco. A decisão é feita na plataforma, com seu login.',
    '/painel/riscos/' || new.risk_id || '#decidir', new.id);
  return null;
end;
$function$;

-- 7. Como o risco nasce pela tela ou pela API
create or replace function public.vendor_risks_birth_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inh int := new.likelihood * new.impact;
  v_res int := new.residual_likelihood * new.residual_impact;
begin
  if private.trusted_backend() then
    return new;
  end if;
  -- Risco vindo de achado herda o prazo do achado, mesmo vencido: o atraso não some.
  if new.due_date < (now() at time zone 'America/Sao_Paulo')::date
     and coalesce(private.op_get('app.risk_from_finding'), 'off') <> 'on' then
    raise exception 'O prazo do risco não pode estar no passado';
  end if;
  if new.residual_likelihood > new.likelihood or new.residual_impact > new.impact then
    return new;  -- o banco recusa com a mensagem própria (residual maior que o inerente)
  end if;
  if v_res < v_inh and not public.reason_ok(new.existing_controls, 10) then
    raise exception 'Descreva o controle existente: sem ele, o residual é igual ao inerente (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  if public.risk_big_drop(v_inh, v_res) or private.enters_appetite(new.category, v_inh, new.category, v_res) then
    perform private.op_set('app.risk_birth:' || new.id, new.residual_likelihood || ',' || new.residual_impact, true);
    new.residual_likelihood := new.likelihood;
    new.residual_impact := new.impact;
  end if;
  return new;
end;
$$;
-- O nome começa com "a_" para rodar antes da linha de base e do prazo de revisão, que usam o residual.
drop trigger if exists vendor_risks_a_birth_guard on public.vendor_risks;
create trigger vendor_risks_a_birth_guard before insert on public.vendor_risks
  for each row execute function public.vendor_risks_birth_guard();

create or replace function public.vendor_risks_birth_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := 'app.risk_birth:' || new.id;
  v_want text := private.op_get(v_name);
begin
  if v_want is null then
    return null;
  end if;
  perform private.op_set(v_name, 'off', true);
  insert into public.risk_review_requests (risk_id, likelihood, impact, res_likelihood, res_impact, category, response,
                                           before_inherent, before_residual, note, requested_by)
  values (new.id, new.likelihood, new.impact, split_part(v_want, ',', 1)::int, split_part(v_want, ',', 2)::int, new.category, new.response,
          new.inherent_score, new.residual_score, left('Residual informado no registro. Controle existente: ' || btrim(new.existing_controls), 1000), auth.uid());
  return null;
end;
$$;
drop trigger if exists vendor_risks_birth_request on public.vendor_risks;
create trigger vendor_risks_birth_request after insert on public.vendor_risks
  for each row execute function public.vendor_risks_birth_request();

-- 8. Risco a partir do achado: não nasce abaixo da gravidade
drop function if exists public.promote_finding(uuid, text, int, int);
create or replace function public.promote_finding(p_finding uuid, p_category text, p_likelihood int, p_impact int, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f     public.findings%rowtype;
  v_risk  uuid;
  v_floor int;
  v_l     int := p_likelihood;
  v_i     int := p_impact;
begin
  if not public.is_staff() and not private.trusted_backend() then
    raise exception 'Somente analista ou admin cria risco a partir do achado';
  end if;
  select * into v_f from public.findings where id = p_finding;
  if v_f.id is null then
    raise exception 'Achado não encontrado';
  end if;
  if p_likelihood is null or p_impact is null or p_likelihood not between 1 and 5 or p_impact not between 1 and 5 then
    raise exception 'Informe probabilidade e impacto do risco, de 1 a 5';
  end if;
  -- Piso de cada gravidade, igual ao de risk_level.
  v_floor := case v_f.severity when 'critico' then 20 when 'alto' then 10 when 'medio' then 5 else 1 end;
  if p_likelihood * p_impact < v_floor then
    if not public.reason_ok(p_note, 10) then
      raise exception 'A nota ficou abaixo da gravidade do achado: escreva o motivo (mínimo 10 caracteres e duas palavras diferentes) para o CISO ou o comitê decidir';
    end if;
    -- A menor nota na faixa do achado, sem baixar o que a pessoa informou.
    select l, i into v_l, v_i from generate_series(p_likelihood, 5) l, generate_series(p_impact, 5) i
     where l * i >= v_floor order by l * i, i desc limit 1;
  end if;
  perform private.op_set('app.risk_from_finding', 'on', true);
  insert into public.vendor_risks
    (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
     existing_controls, due_date, created_by)
  values
    (v_f.vendor_id, left('Achado: ' || v_f.title, 200), p_category, v_l, v_i, v_l, v_i,
     'Residual igual ao inerente até a correção do achado.', v_f.due_date, auth.uid())
  returning id into v_risk;
  perform private.op_set('app.risk_from_finding', 'off', true);
  insert into public.finding_risks (finding_id, risk_id) values (p_finding, v_risk);
  if v_l * v_i > p_likelihood * p_impact then
    insert into public.risk_review_requests (risk_id, likelihood, impact, res_likelihood, res_impact, category, response,
                                             before_inherent, before_residual, note, requested_by)
    values (v_risk, p_likelihood, p_impact, p_likelihood, p_impact, p_category, 'tratar', v_l * v_i, v_l * v_i,
            left('Nota abaixo da gravidade do achado: ' || btrim(p_note), 1000), auth.uid());
  end if;
  return v_risk;
end;
$$;
revoke all on function public.promote_finding(uuid, text, int, int, text) from public, anon;
grant execute on function public.promote_finding(uuid, text, int, int, text) to authenticated;

revoke all on function public.vendor_risks_birth_guard() from public, anon, authenticated;
revoke all on function public.vendor_risks_birth_request() from public, anon, authenticated;
revoke all on function public.risk_closure_approvals_immutable() from public, anon, authenticated;
