-- 108: o envio da correção (itens 76, 80, 81, 84 e 86; regra R8). Só dados sintéticos.
-- Correção sem arquivo só vale com o motivo de quem valida. Cada entrega fica guardada, com o texto, os arquivos e a
-- resposta do analista. O texto devolvido não pode ser reenviado igual. Pode rodar mais de uma vez.

alter table public.remediation_actions add column if not exists no_file_reason text;
alter table public.remediation_actions drop constraint if exists remediation_actions_no_file_reason_check;
alter table public.remediation_actions add constraint remediation_actions_no_file_reason_check check (no_file_reason is null or char_length(no_file_reason) <= 500);
grant update (no_file_reason) on public.remediation_actions to authenticated;

-- 1. As entregas de cada ação. Só os gatilhos escrevem; a tabela de ações já vai para a trilha.
create table if not exists public.action_submissions (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references public.remediation_actions(id) on delete cascade,
  n integer not null check (n >= 1),
  evidence_note text not null,
  remaining_note text,
  evidence_comment text,
  submitted_by uuid,
  submitted_via text,
  submitted_at timestamptz not null default now(),
  file_ids uuid[] not null default '{}',
  outcome text check (outcome in ('devolvida', 'aceita', 'aceita_parcial', 'cancelada')),
  decision_note text,
  decided_by uuid,
  decided_at timestamptz,
  unique (action_id, n)
);
alter table public.action_submissions enable row level security;
alter table public.action_submissions force row level security;
revoke all on public.action_submissions from public, anon, authenticated;
grant select on public.action_submissions to authenticated;
drop policy if exists action_submissions_select on public.action_submissions;
create policy action_submissions_select on public.action_submissions for select to authenticated using (
  (select public.is_member()) and exists (select 1 from public.remediation_actions a where a.id = action_id));

-- 2. O que já aconteceu vem da trilha: uma linha por envio, com a resposta que veio depois.
insert into public.action_submissions (action_id, n, evidence_note, remaining_note, evidence_comment, submitted_by, submitted_via, submitted_at,
                                       file_ids, outcome, decision_note, decided_by, decided_at)
select e.id, e.n, coalesce(e.after ->> 'evidence_note', ''), e.after ->> 'remaining_note', e.after ->> 'evidence_comment',
       e.actor_id, e.after ->> 'submitted_via', e.at,
       coalesce((select array_agg(f.id order by f.created_at) from public.evidence_files f
                  where f.action_id = e.id and f.created_at <= e.at and f.created_at > coalesce(e.anterior, '-infinity')), '{}'),
       case d.after ->> 'status' when 'em_andamento' then 'devolvida' when 'cancelada' then 'cancelada'
            when 'concluida' then case when d.after -> 'validation_checklist' ->> 'partial' = 'true' then 'aceita_parcial' else 'aceita' end end,
       d.after ->> 'validation_note', d.actor_id, d.at
  from (select a.id, l.id as log_id, l.at, l.actor_id, l.after,
               row_number() over (partition by a.id order by l.id) as n, lag(l.at) over (partition by a.id order by l.id) as anterior
          from public.audit_log l join public.remediation_actions a on a.id::text = l.entity_id
         where l.entity = 'remediation_actions' and l.action = 'UPDATE'
           and l.after ->> 'status' = 'aguardando_validacao' and l.before ->> 'status' <> 'aguardando_validacao'
           and not exists (select 1 from public.action_submissions s where s.action_id = a.id)) e
  left join lateral (select l.after, l.actor_id, l.at from public.audit_log l
                      where l.entity = 'remediation_actions' and l.entity_id = e.id::text and l.id > e.log_id and l.action = 'UPDATE'
                        and l.before ->> 'status' = 'aguardando_validacao' and l.after ->> 'status' <> 'aguardando_validacao'
                      order by l.id limit 1) d on true;

create or replace function public.remediation_actions_resubmit() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare
  v_last public.action_submissions%rowtype;
begin
  if new.status = 'aguardando_validacao' and old.status <> 'aguardando_validacao' and not private.trusted_backend() then
    select * into v_last from public.action_submissions where action_id = new.id order by n desc limit 1;
    -- 108 (item 86): o analista já recusou este texto. Espaço e maiúscula não contam como mudança.
    if v_last.outcome = 'devolvida'
       and lower(regexp_replace(btrim(new.evidence_note), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(v_last.evidence_note), '\s+', ' ', 'g')) then
      raise exception 'Este texto é igual ao que foi devolvido; escreva o que mudou desde então';
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists remediation_actions_resubmit on public.remediation_actions;
create trigger remediation_actions_resubmit before update of status on public.remediation_actions
  for each row execute function public.remediation_actions_resubmit();

create or replace function public.remediation_actions_log_submission() returns trigger
language plpgsql security definer set search_path to '' as $function$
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
       set outcome = case new.status when 'em_andamento' then 'devolvida' when 'cancelada' then 'cancelada'
                                     else case when new.validation_checklist ->> 'partial' = 'true' then 'aceita_parcial' else 'aceita' end end,
           decision_note = new.validation_note, decided_by = auth.uid(), decided_at = now()
     where s.action_id = new.id and s.outcome is null
       and s.n = (select max(x.n) from public.action_submissions x where x.action_id = new.id);
  end if;
  return null;
end;
$function$;
drop trigger if exists remediation_actions_log_submission on public.remediation_actions;
create trigger remediation_actions_log_submission after update on public.remediation_actions
  for each row execute function public.remediation_actions_log_submission();
revoke all on function public.remediation_actions_resubmit(), public.remediation_actions_log_submission() from public, anon, authenticated;

-- 3. Sem arquivo, só com motivo (R8). O motivo também vai para o encerramento automático do achado.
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
    -- 108 (R8): correção sem arquivo só vale com o motivo escrito de quem valida.
    if exists (select 1 from public.evidence_files e where e.action_id = new.id) then
      new.no_file_reason := null;
    elsif not public.reason_ok(new.no_file_reason, 10) then
      raise exception 'Correção sem arquivo: escreva por que a descrição basta, com pelo menos 10 caracteres e duas palavras';
    end if;
    new.validation_checklist := jsonb_build_object('matches', true, 'readable', true, 'scope', true, 'at', now())
      || case when private.op_get('app.action_rest') = 'on' then '{"partial": true}'::jsonb else '{}'::jsonb end;  -- 107: diz se foi só a parte entregue
  else
    -- Checklist only changes together with the validation.
    new.validation_checklist := old.validation_checklist;
    new.no_file_reason := old.no_file_reason;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remediation_actions_autoclose_finding()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_finding public.findings%rowtype;
  v_who     text;
  v_risk    record;
begin
  if new.finding_id is null or new.status <> 'concluida' or old.status = 'concluida' then
    return null;
  end if;
  select * into v_finding from public.findings where id = new.finding_id;
  if v_finding.id is null or v_finding.status in ('encerrado', 'descartado') then
    return null;
  end if;
  if exists (select 1 from public.remediation_actions a
             where a.finding_id = new.finding_id and a.id <> new.id
               and a.status in ('aberta', 'em_andamento', 'aguardando_validacao')) then
    return null;
  end if;

  v_who := coalesce((select display_name from public.profiles where user_id = new.validated_by), 'analista');
  update public.findings
     set status = 'encerrado',
         closure_note = left(format('Encerrado automaticamente: ação "%s" validada por %s em %s.',
                                    new.title, v_who, to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'))
                             || case when new.no_file_reason is not null then ' Sem arquivo anexado. Motivo: ' || new.no_file_reason else '' end, 1000)
   where id = new.finding_id;

  if to_regprocedure('public.notify_user(uuid,uuid,text,text,text,text,uuid)') is not null then
    for v_risk in
      select r.id, r.title, r.created_by from public.finding_risks fr
      join public.vendor_risks r on r.id = fr.risk_id
      where fr.finding_id = new.finding_id and r.status <> 'encerrado'
    loop
      execute 'select public.notify_user($1, $2, $3, $4, $5, $6, $7)'
        using v_risk.created_by, new.vendor_id, 'revisar_risco',
              left('Revisar risco residual: ' || v_risk.title, 200),
              left('O achado "' || v_finding.title || '" foi encerrado. Reavalie o risco residual.', 500),
              '/painel/fornecedores/' || new.vendor_id || '#riscos', v_risk.id;
    end loop;
  end if;
  return null;
end;
$function$;

drop function if exists public.validate_action_partial(uuid, jsonb, text, text, date);
CREATE OR REPLACE FUNCTION public.validate_action_partial(p_action uuid, p_checklist jsonb, p_note text, p_rest text, p_rest_due date, p_no_file text default null)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  update public.remediation_actions set status = 'concluida', validation_checklist = p_checklist, validation_note = btrim(p_note), no_file_reason = nullif(btrim(coalesce(p_no_file, '')), '') where id = p_action;
  perform private.op_set('app.action_rest', 'off', true);
  return v_id;
end;
$function$;

revoke all on function public.validate_action_partial(uuid, jsonb, text, text, date, text) from public, anon;
grant execute on function public.validate_action_partial(uuid, jsonb, text, text, date, text) to authenticated;

-- 4. O portal mostra cada entrega.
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
