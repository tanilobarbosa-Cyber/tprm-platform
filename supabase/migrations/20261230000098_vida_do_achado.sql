-- 098: vida do achado (regras R4, R5 e R6, e a reabertura com motivo, aprovadas em 30/12/2026).
--
-- R4. A primeira prorrogação é do analista; da segunda em diante, o CISO aprova. Se a gravidade sobe,
--     vale o menor entre o prazo atual e o da nova gravidade, contado do dia da mudança.
-- R5. Se a gravidade do achado muda, o risco ligado pede nova revisão. Achado não se liga a risco com
--     nota abaixo da gravidade dele.
-- R6. Achado alto ou crítico tem risco ligado ou motivo escrito para não ter.
-- Reabertura. Achado fechado não muda. Reabrir pede motivo e guarda o encerramento anterior.
-- Pode rodar de novo sem efeito colateral. Nenhum achado nem risco existente muda.

-- 1. Colunas e tabelas
alter table public.findings add column if not exists risk_waiver_reason text check (char_length(risk_waiver_reason) <= 1000);
alter table public.findings add column if not exists risk_waived_by uuid references auth.users (id) on delete set null;
alter table public.findings add column if not exists risk_waived_at timestamptz;
comment on column public.findings.risk_waiver_reason is 'R6 (098): por que este achado alto ou crítico não tem risco ligado. Só waive_finding_risk grava.';
alter table public.vendor_risks add column if not exists review_reason text check (char_length(review_reason) <= 500);
comment on column public.vendor_risks.review_reason is 'R5 (098): por que o risco pede revisão antes da data. A revisão (risk_review_apply) limpa.';

create table if not exists public.finding_events (
  id         uuid primary key default gen_random_uuid(),
  finding_id uuid not null references public.findings (id) on delete cascade,
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  kind       text not null check (kind in ('reaberto', 'excecao')),
  before     jsonb not null,
  after      jsonb not null,
  note       text not null check (char_length(note) between 10 and 1000),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
comment on table public.finding_events is '098: reabertura (com o encerramento anterior) e exceção de CISO ou comitê no achado. Só função grava; não muda.';
create index if not exists finding_events_finding_idx on public.finding_events (finding_id, created_at desc);

create table if not exists public.finding_extension_requests (
  id            uuid primary key default gen_random_uuid(),
  finding_id    uuid not null references public.findings (id) on delete cascade,
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  old_due       date not null,
  new_due       date not null,
  reason        text not null check (char_length(reason) between 10 and 500),
  status        text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  requested_by  uuid not null references auth.users (id),
  requested_at  timestamptz not null default now(),
  decided_by    uuid references auth.users (id),
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 1000)
);
comment on table public.finding_extension_requests is 'R4 (098): prorrogação do achado a partir da segunda, pendente até o CISO decidir.';
create unique index if not exists finding_extension_one_open on public.finding_extension_requests (finding_id) where status = 'pendente';

do $$
declare t text;
begin
  foreach t in array array['finding_events', 'finding_extension_requests'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t || '_audit', t);
    execute format('drop trigger if exists zz_block_visitor_writes on public.%I', t);
    execute format('create trigger zz_block_visitor_writes before insert or update or delete on public.%I for each statement execute function public.block_visitor_writes()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.sees_all_vendors()) or public.can_see_vendor(vendor_id))', t || '_select', t);
  end loop;
end $$;
drop trigger if exists finding_extension_requests_close_notices on public.finding_extension_requests;
create trigger finding_extension_requests_close_notices after update of status on public.finding_extension_requests
  for each row execute function private.close_approval_notices();

-- O histórico não muda nem some (só sai junto com o fornecedor, na limpeza da demonstração).
create or replace function public.finding_events_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(private.op_get('app.demo_purge'), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Histórico do achado não pode ser alterado nem apagado';
end;
$$;
revoke all on function public.finding_events_immutable() from public, anon, authenticated;
drop trigger if exists finding_events_no_change on public.finding_events;
create trigger finding_events_no_change before update or delete on public.finding_events
  for each row execute function public.finding_events_immutable();

-- 2. Menor nota de cada gravidade (igual a risk_level)
create or replace function private.severity_floor(p_severity text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_severity when 'critico' then 20 when 'alto' then 10 when 'medio' then 5 else 1 end;
$$;
revoke all on function private.severity_floor(text) from public, anon, authenticated;

-- 3. Achado: fechado não muda, prazo pela gravidade, dispensa e marca de prorrogado protegidas
CREATE OR REPLACE FUNCTION public.findings_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_closed_old boolean;
  v_closed_new boolean;
  v_today      date := (now() at time zone 'America/Sao_Paulo')::date;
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
    new.severity_baseline := new.severity;  -- 072 (G-04)
    new.risk_waiver_reason := null;  -- 098 (R6): só waive_finding_risk grava
    new.risk_waived_by := null;
    new.risk_waived_at := null;
    return new;
  end if;

  -- 098: achado fechado é registro. Só reopen_finding muda, com motivo, e guarda o encerramento anterior.
  if old.status in ('encerrado', 'descartado') and not private.trusted_backend()
     and coalesce(private.op_get('app.finding_reopen'), 'off') <> 'on'
     and (row(new.status, new.title, new.description, new.severity, new.severity_reason, new.due_date, new.due_extended,
              new.control_code, new.closure_note, new.review, new.is_blocker)
            is distinct from
          row(old.status, old.title, old.description, old.severity, old.severity_reason, old.due_date, old.due_extended,
              old.control_code, old.closure_note, old.review, old.is_blocker)
          or (pg_trigger_depth() = 1
              and row(new.owner_id, new.control_id) is distinct from row(old.owner_id, old.control_id))) then
    raise exception 'Achado encerrado não muda; para corrigir, reabra o achado com o motivo';
  end if;
  -- 098: marca de prorrogado e dispensa de risco só mudam pelas funções próprias.
  if coalesce(private.op_get('app.finding_extend'), 'off') <> 'on' then
    new.due_extended := old.due_extended;
  end if;
  if coalesce(private.op_get('app.finding_waiver'), 'off') <> 'on' then
    new.risk_waiver_reason := old.risk_waiver_reason;
    new.risk_waived_by := old.risk_waived_by;
    new.risk_waived_at := old.risk_waived_at;
  end if;

  -- 072 (G-04): a linha de base da severidade sobe com o pico e só muda para baixo por decisão de CISO ou comitê.
  if private.op_get('app.finding_baseline_reset') = 'on' then
    new.severity_baseline := new.severity;
  else
    new.severity_baseline := (array['baixo', 'medio', 'alto', 'critico'])[greatest(
      coalesce(array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity_baseline), 0),
      array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity))];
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
    if array_position(array['baixo', 'medio', 'alto', 'critico'], new.severity)
       > array_position(array['baixo', 'medio', 'alto', 'critico'], old.severity) then
      -- 098 (R4): subiu, vale o menor entre o prazo atual e o da nova gravidade contado de hoje, mesmo já prorrogado.
      new.due_date := least(old.due_date, v_today + public.finding_sla_days(new.severity));
      -- 098 (R6): a dispensa valia para a gravidade menor.
      new.risk_waiver_reason := null;
      new.risk_waived_by := null;
      new.risk_waived_at := null;
    elsif not old.due_extended then
      new.due_date := (old.created_at at time zone 'America/Sao_Paulo')::date + public.finding_sla_days(new.severity);
    else
      new.due_date := old.due_date;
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
        if not exists (select 1 from public.remediation_actions a where a.finding_id = old.id and a.status = 'concluida'
                         -- 098: depois de reaberto, a correção validada antes não vale de novo.
                         and a.validated_at >= coalesce((select max(e.created_at) from public.finding_events e
                                                          where e.finding_id = old.id and e.kind = 'reaberto'), '-infinity'))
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
    new.closure_note := null;  -- 098: a nota anterior fica em finding_events
  else
    new.closed_by := old.closed_by;
    new.closed_at := old.closed_at;
  end if;
  return new;
end;
$function$;

-- 4. A gravidade mudou: o risco ligado pede revisão, e o pedido de prazo perde a base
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
    new.review_reason    := null;  -- 098
    return new;
  end if;
  if not private.trusted_backend() and coalesce(private.op_get('app.risk_review'), 'off') <> 'on' then
    new.next_review_at   := old.next_review_at;
    new.last_reviewed_at := old.last_reviewed_at;
    new.last_reviewed_by := old.last_reviewed_by;
    new.last_review_note := old.last_review_note;
    new.review_reason    := old.review_reason;  -- 098
  end if;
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
         last_review_note    = left(btrim(p_note), 1000),
         review_reason       = null  -- 098: a revisão pedida foi feita
   where id = p_risk and status <> 'encerrado';
  if not found then
    perform private.op_set('app.risk_review', 'off', true);
    raise exception 'Este risco não pode ser revisado';
  end if;
  perform private.op_set('app.risk_review', 'off', true);
  return v_next;
end;
$function$;

create or replace function public.findings_severity_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome jsonb := '{"baixo": "Baixo", "medio": "Médio", "alto": "Alto", "critico": "Crítico"}';
  v_txt  text;
  v_risk record;
begin
  if new.severity is distinct from old.severity then
    v_txt := left(format('A gravidade do achado "%s" mudou de %s para %s.', left(new.title, 200), v_nome ->> old.severity, v_nome ->> new.severity), 500);
    for v_risk in
      select r.id, r.title, r.created_by from public.finding_risks fr
        join public.vendor_risks r on r.id = fr.risk_id
       where fr.finding_id = new.id and r.status <> 'encerrado'
    loop
      perform private.op_set('app.risk_review', 'on', true);
      update public.vendor_risks
         set review_reason = v_txt,
             next_review_at = least(next_review_at, (now() at time zone 'America/Sao_Paulo')::date)
       where id = v_risk.id;
      perform private.op_set('app.risk_review', 'off', true);
      perform public.notify_user(v_risk.created_by, new.vendor_id, 'revisar_risco', 'Revisar risco: ' || v_risk.title,
                                 v_txt || ' Confira se a nota do risco ainda vale.', '/painel/riscos/' || v_risk.id, v_risk.id);
    end loop;
  end if;
  if new.severity is distinct from old.severity or new.status in ('encerrado', 'descartado') then
    update public.finding_extension_requests
       set status = 'cancelado', decided_at = now(),
           decision_note = case when new.severity is distinct from old.severity then 'Cancelado: a gravidade do achado mudou.'
                                else 'Cancelado: o achado foi fechado.' end
     where finding_id = new.id and status = 'pendente';
  end if;
  return null;
end;
$$;
revoke all on function public.findings_severity_changed() from public, anon, authenticated;
drop trigger if exists findings_severity_changed on public.findings;
create trigger findings_severity_changed after update of severity, status on public.findings
  for each row when (old.severity is distinct from new.severity or old.status is distinct from new.status)
  execute function public.findings_severity_changed();

CREATE OR REPLACE FUNCTION public.finding_risks_same_vendor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_f public.findings%rowtype;
  v_r public.vendor_risks%rowtype;
begin
  if (select vendor_id from public.findings where id = new.finding_id)
     is distinct from (select vendor_id from public.vendor_risks where id = new.risk_id) then
    raise exception 'Achado e risco precisam ser do mesmo fornecedor';
  end if;
  -- 098 (R5): ligar a um risco menor que o achado seria nascer abaixo da gravidade, sem a segunda pessoa.
  if not private.trusted_backend() then
    select * into v_f from public.findings where id = new.finding_id;
    select * into v_r from public.vendor_risks where id = new.risk_id;
    if v_f.status in ('encerrado', 'descartado') or v_r.status = 'encerrado' then
      raise exception 'Só achado aberto se liga a risco aberto';
    end if;
    if v_r.inherent_score < private.severity_floor(v_f.severity) then
      raise exception 'A nota deste risco está abaixo da gravidade do achado: revise a nota do risco antes, ou use Promover a risco';
    end if;
  end if;
  new.linked_by := coalesce(auth.uid(), new.linked_by);
  new.linked_at := now();
  return new;
end;
$function$;

-- 5. Prorrogação: a primeira vale na hora; da segunda em diante, pedido ao CISO
create or replace function private.apply_finding_extension(p_finding uuid, p_due date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.op_set('app.finding_extend', 'on', true);
  update public.findings
     set due_date = p_due, due_extended = true,
         description = left(coalesce(description, '') || E'\n[Prorrogado de ' || to_char(due_date, 'DD/MM/YYYY')
                            || ' para ' || to_char(p_due, 'DD/MM/YYYY') || ': ' || btrim(p_reason) || ']', 2000)
   where id = p_finding;
  perform private.op_set('app.finding_extend', 'off', true);
end;
$$;
revoke all on function private.apply_finding_extension(uuid, date, text) from public, anon, authenticated;

drop function if exists public.extend_finding(uuid, date, text);
create function public.extend_finding(p_finding uuid, p_due date, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f  public.findings%rowtype;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode prorrogar';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Informe o motivo da prorrogação (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  select * into v_f from public.findings where id = p_finding and status not in ('encerrado', 'descartado') for update;
  if v_f.id is null then
    raise exception 'Este achado não pode ser prorrogado';
  end if;
  if exists (select 1 from public.finding_extension_requests where finding_id = p_finding and status = 'pendente') then
    raise exception 'Este achado já tem pedido de prorrogação esperando o CISO';
  end if;
  if p_due is null or p_due <= v_f.due_date or p_due > v_f.due_date + 180 then
    raise exception 'Novo prazo deve ser depois do atual e no máximo 180 dias além dele';
  end if;
  if not v_f.due_extended then
    perform private.apply_finding_extension(p_finding, p_due, left(btrim(p_reason), 500));
    return 'prorrogado';
  end if;
  insert into public.finding_extension_requests (finding_id, vendor_id, old_due, new_due, reason, requested_by)
  values (p_finding, v_f.vendor_id, v_f.due_date, p_due, left(btrim(p_reason), 500), auth.uid())
  returning id into v_id;
  perform private.notify_approvers(array['ciso'], auth.uid(), v_f.vendor_id,
    'Prorrogação de achado para aprovar: ' || private.vendor_name(v_f.vendor_id),
    format('Achado "%s": de %s para %s. O achado já foi prorrogado antes.', left(v_f.title, 120),
           to_char(v_f.due_date, 'DD/MM/YYYY'), to_char(p_due, 'DD/MM/YYYY')),
    '/painel/fornecedores/' || v_f.vendor_id || '?aba=achados#achado-' || p_finding, v_id);
  return 'pendente';
end;
$$;
revoke all on function public.extend_finding(uuid, date, text) from public, anon;
grant execute on function public.extend_finding(uuid, date, text) to authenticated;

create or replace function public.decide_finding_extension(p_request uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.finding_extension_requests%rowtype;
  v_f public.findings%rowtype;
begin
  if not (public.has_mfa() and coalesce(public.app_role() = 'ciso', false)) then
    raise exception 'Prorrogação do achado: a partir da segunda, só o CISO decide, com MFA';
  end if;
  select * into v_q from public.finding_extension_requests where id = p_request and status = 'pendente' for update;
  if v_q.id is null then
    raise exception 'Prorrogação do achado: o pedido não existe ou já foi decidido';
  end if;
  if v_q.requested_by = auth.uid() then
    raise exception 'Segregação de funções: quem pediu a prorrogação não a aprova';
  end if;
  if not coalesce(p_approve, false) and not public.reason_ok(p_note, 10) then
    raise exception 'Prorrogação do achado: para recusar, escreva o motivo (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  select * into v_f from public.findings where id = v_q.finding_id for update;
  if p_approve then
    if v_f.status in ('encerrado', 'descartado') or v_q.new_due <= v_f.due_date then
      raise exception 'Prorrogação do achado: o prazo mudou depois do pedido; recuse e peça outro';
    end if;
    perform private.apply_finding_extension(v_q.finding_id, v_q.new_due, v_q.reason || ' (aprovada pelo CISO)');
  end if;
  update public.finding_extension_requests
     set status = case when p_approve then 'aprovado' else 'recusado' end, decided_by = auth.uid(), decided_at = now(),
         decision_note = left(nullif(btrim(p_note), ''), 1000)
   where id = p_request;
end;
$$;
revoke all on function public.decide_finding_extension(uuid, boolean, text) from public, anon;
grant execute on function public.decide_finding_extension(uuid, boolean, text) to authenticated;

-- 6. Achado alto ou crítico sem risco: motivo escrito
create or replace function public.waive_finding_risk(p_finding uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f public.findings%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Achado sem risco: só analista ou admin registra o motivo';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Achado sem risco: escreva o motivo (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  select * into v_f from public.findings where id = p_finding for update;
  if v_f.id is null or v_f.status in ('encerrado', 'descartado') or v_f.severity not in ('alto', 'critico') then
    raise exception 'Achado sem risco: o motivo só vale para achado alto ou crítico aberto';
  end if;
  if exists (select 1 from public.finding_risks fr join public.vendor_risks r on r.id = fr.risk_id
              where fr.finding_id = p_finding and r.status <> 'encerrado') then
    raise exception 'Achado sem risco: este achado já tem risco ligado';
  end if;
  perform private.op_set('app.finding_waiver', 'on', true);
  update public.findings set risk_waiver_reason = left(btrim(p_reason), 1000), risk_waived_by = auth.uid(), risk_waived_at = now()
   where id = p_finding;
  perform private.op_set('app.finding_waiver', 'off', true);
end;
$$;
revoke all on function public.waive_finding_risk(uuid, text) from public, anon;
grant execute on function public.waive_finding_risk(uuid, text) to authenticated;

-- 7. Reabrir com motivo, guardando o encerramento anterior
create or replace function public.reopen_finding(p_finding uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f public.findings%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Reabrir achado: só analista ou admin';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Reabrir achado: escreva o motivo (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  select * into v_f from public.findings where id = p_finding for update;
  if v_f.id is null or v_f.status not in ('encerrado', 'descartado') then
    raise exception 'Reabrir achado: ele não existe ou já está aberto';
  end if;
  insert into public.finding_events (finding_id, vendor_id, kind, before, after, note, created_at)
  values (p_finding, v_f.vendor_id, 'reaberto',
          jsonb_build_object('status', v_f.status, 'closure_note', v_f.closure_note, 'closed_by', v_f.closed_by, 'closed_at', v_f.closed_at),
          jsonb_build_object('status', 'aberto'), left(btrim(p_reason), 1000), clock_timestamp());
  perform private.op_set('app.finding_reopen', 'on', true);
  update public.findings set status = 'aberto' where id = p_finding;
  perform private.op_set('app.finding_reopen', 'off', true);
end;
$$;
revoke all on function public.reopen_finding(uuid, text) from public, anon;
grant execute on function public.reopen_finding(uuid, text) to authenticated;

-- 8. Exceção de CISO ou comitê fica no histórico do achado, para quem decide o fornecedor ver
CREATE OR REPLACE FUNCTION public.decide_finding_exception(p_finding uuid, p_severity text, p_discard boolean, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_f    public.findings%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() in ('ciso', 'committee'), false)) then
    raise exception 'Achado de bloqueio: só CISO ou comitê, com MFA, rebaixa ou descarta';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para mudar a severidade do achado';
  end if;
  select * into v_f from public.findings where id = p_finding for update;
  if not found or not public.can_see_vendor(v_f.vendor_id) or v_f.status in ('encerrado', 'descartado') then
    raise exception 'Achado: não encontrado ou já fechado';
  end if;
  if coalesce(p_discard, false) then
    update public.findings set status = 'descartado', closure_note = left(v_note, 1000) where id = p_finding;
    insert into public.finding_events (finding_id, vendor_id, kind, before, after, note)
    values (p_finding, v_f.vendor_id, 'excecao', jsonb_build_object('severity', v_f.severity, 'status', v_f.status),
            jsonb_build_object('severity', v_f.severity, 'status', 'descartado'), left(v_note, 1000));
  else
    if p_severity is null or p_severity not in ('baixo', 'medio', 'alto', 'critico') or p_severity = v_f.severity then
      raise exception 'Achado: escolha uma severidade diferente da atual';
    end if;
    perform private.op_set('app.finding_baseline_reset', 'on', true);  -- 072: decisão da alçada vira a nova linha de base
    update public.findings set severity = p_severity, severity_reason = left(v_note, 500) where id = p_finding;
    perform private.op_set('app.finding_baseline_reset', 'off', true);
    insert into public.finding_events (finding_id, vendor_id, kind, before, after, note)
    values (p_finding, v_f.vendor_id, 'excecao', jsonb_build_object('severity', v_f.severity, 'status', v_f.status),
            jsonb_build_object('severity', p_severity, 'status', v_f.status), left(v_note, 1000));
  end if;
end;
$function$;
