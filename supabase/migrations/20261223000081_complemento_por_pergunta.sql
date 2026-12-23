-- =====================================================================
-- Migração 081 (UX-14b, item 38 da revisão de UX, página 43): pedido de
-- complemento por pergunta, e sino que zera o número ao abrir.
--
-- Antes: o analista só devolvia o questionário inteiro (076). O fornecedor
-- podia mudar qualquer resposta, inclusive as que o analista já tinha aceitado,
-- e nada dizia qual pergunta precisava de complemento.
-- Mercado: no ServiceNow TPRM o revisor marca "Follow up" em cada pergunta,
-- escreve um comentário que o fornecedor vê e devolve com prazo novo.
--
-- Agora:
--  1) assessment_complements guarda cada pedido: perguntas, motivo, quem pediu,
--     prazo antes e depois, foto das respostas no momento do pedido e as
--     mensagens do fornecedor. Só cresce: o pedido não é apagado nem reescrito
--     (só o status fecha e as mensagens entram enquanto está aberto). Auditado.
--  2) request_complement(avaliação, perguntas, motivo, prazo): só analista ou
--     admin, com a avaliação respondida ou em revisão. Reabre o questionário
--     com prazo novo e avisa o fornecedor no portal e por e-mail.
--  3) Trava no banco, não só na tela: com pedido aberto, resposta e arquivo
--     só entram nas perguntas pedidas, e a pergunta de integração não muda.
--     O arquivo antigo continua guardado (answer_evidence_files já não aceita
--     apagar nem alterar); a pergunta pedida aceita até 3 arquivos a mais.
--  4) Enviar o complemento exige, em cada pergunta pedida, resposta alterada,
--     arquivo novo ou mensagem para o analista (mín. 10 caracteres). Ao enviar,
--     o pedido fecha como "respondido"; se a avaliação for cancelada, fecha
--     como "cancelado".
--  5) Sino (achado da homologação de 22/12/2026): notifications.seen_at.
--     Abrir o painel zera o número (mark_notifications_seen); o aviso segue
--     destacado até o clique (read_at), como na Atlassian. read_at continua
--     sendo a prova de "abriu o aviso" na tela da avaliação.
-- Funções redefinidas a partir da versão mais recente: vendor_assessment_open
-- (076) e my_notifications (012). vendor_set_integration (072) e
-- can_upload_evidence (023) são ajustadas por troca de texto conferida.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Pedido de complemento
-- ---------------------------------------------------------------------
create table if not exists public.assessment_complements (
  id             uuid primary key default gen_random_uuid(),
  assessment_id  uuid not null references public.assessments (id) on delete restrict,
  positions      smallint[] not null check (cardinality(positions) between 1 and 999),
  reason         text not null check (char_length(reason) between 10 and 1000),
  requested_by   uuid not null references auth.users (id),
  requested_role text not null,
  requested_at   timestamptz not null default now(),
  due_before     date not null,
  due_after      date not null,
  before_answers jsonb not null default '{}'::jsonb,
  vendor_notes   jsonb not null default '{}'::jsonb,
  status         text not null default 'aberto' check (status in ('aberto', 'respondido', 'cancelado')),
  closed_at      timestamptz
);

create unique index if not exists assessment_complements_one_open
  on public.assessment_complements (assessment_id) where status = 'aberto';
create index if not exists assessment_complements_assessment_idx
  on public.assessment_complements (assessment_id, requested_at desc);

-- Só cresce: nada é apagado; o pedido só fecha, e as mensagens do fornecedor
-- só mudam enquanto ele está aberto.
create or replace function private.assessment_complements_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Pedido de complemento não pode ser apagado';
  end if;
  if old.status <> 'aberto' then
    raise exception 'Pedido de complemento já fechado';
  end if;
  if (new.id, new.assessment_id, new.positions, new.reason, new.requested_by, new.requested_role,
      new.requested_at, new.due_before, new.due_after, new.before_answers)
     is distinct from
     (old.id, old.assessment_id, old.positions, old.reason, old.requested_by, old.requested_role,
      old.requested_at, old.due_before, old.due_after, old.before_answers) then
    raise exception 'Pedido de complemento não pode ser alterado';
  end if;
  if new.status <> 'aberto' and new.closed_at is null then
    new.closed_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.assessment_complements_guard() from public, anon, authenticated;

drop trigger if exists assessment_complements_guard on public.assessment_complements;
create trigger assessment_complements_guard
  before update or delete on public.assessment_complements
  for each row execute function private.assessment_complements_guard();

drop trigger if exists assessment_complements_audit on public.assessment_complements;
create trigger assessment_complements_audit
  after insert or update on public.assessment_complements
  for each row execute function public.audit_row_change();

alter table public.assessment_complements enable row level security;
alter table public.assessment_complements force row level security;
drop policy if exists assessment_complements_select_member on public.assessment_complements;
create policy assessment_complements_select_member on public.assessment_complements
  for select to authenticated using ((select public.is_member()));
revoke all on public.assessment_complements from anon, authenticated;
grant select on public.assessment_complements to authenticated;

-- Pedido aberto da avaliação (ou linha vazia).
create or replace function private.open_complement(p_assessment uuid)
returns public.assessment_complements
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.assessment_complements c
   where c.assessment_id = p_assessment and c.status = 'aberto';
$$;
revoke all on function private.open_complement(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Analista pede o complemento
-- ---------------------------------------------------------------------
create or replace function public.request_complement(p_assessment uuid, p_positions int[], p_reason text,
                                                     p_due date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_a      public.assessments%rowtype;
  v_pos    smallint[];
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_due    date;
  v_bad    int;
  v_id     uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode pedir complemento';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'Pedido de complemento: escreva pelo menos 10 caracteres dizendo o que falta';
  end if;
  select array_agg(distinct p order by p)::smallint[] into v_pos
    from unnest(coalesce(p_positions, '{}')) p where p is not null;
  if v_pos is null or cardinality(v_pos) = 0 then
    raise exception 'Marque pelo menos uma pergunta para o complemento';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if v_a.id is null or v_a.status not in ('respondido', 'em_revisao') then
    raise exception 'Esta avaliação não está no status certo para este passo';
  end if;
  select count(*) into v_bad from unnest(v_pos) p
   where not exists (select 1 from public.questionnaire_items i
                      where i.questionnaire_id = v_a.questionnaire_id and i.position = p);
  if v_bad > 0 then
    raise exception 'Pergunta inexistente no questionário';
  end if;
  v_due := coalesce(p_due, greatest(v_a.due_date, v_today + 7));
  if v_due < v_today or v_due > v_today + 60 then
    raise exception 'Novo prazo: escolha uma data entre hoje e 60 dias';
  end if;

  insert into public.assessment_complements (assessment_id, positions, reason, requested_by, requested_role,
                                             due_before, due_after, before_answers)
  values (v_a.id, v_pos, left(v_reason, 1000), auth.uid(), coalesce(public.app_role(), 'analyst'),
          v_a.due_date, v_due,
          coalesce((select jsonb_object_agg(x.position::text, jsonb_build_object(
                      'answer', x.answer, 'comment', x.comment, 'evidence_note', x.evidence_note,
                      'na_justification', x.na_justification, 'gate_answer', x.gate_answer, 'detail', x.detail))
                      from public.assessment_answers x
                     where x.assessment_id = v_a.id and x.position = any (v_pos)), '{}'::jsonb))
  returning id into v_id;

  update public.assessments
     set status = 'em_andamento', submitted_at = null, due_date = v_due,
         return_reason = left(v_reason, 1000), returned_at = now(), returned_by = auth.uid()
   where id = v_a.id;

  perform public.notify_vendor(v_a.vendor_id, 'questionario_devolvido',
    case when cardinality(v_pos) = 1 then 'Complemento pedido em 1 pergunta'
         else 'Complemento pedido em ' || cardinality(v_pos) || ' perguntas' end,
    'Pedido: ' || left(v_reason, 470), v_a.id);
  return v_id;
end;
$$;
revoke all on function public.request_complement(uuid, int[], text, date) from public, anon;
grant execute on function public.request_complement(uuid, int[], text, date) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Trava no banco: com pedido aberto, só as perguntas pedidas mudam
-- ---------------------------------------------------------------------
create or replace function private.complement_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record := case when tg_op = 'DELETE' then old else new end;
  v_c   public.assessment_complements%rowtype;
begin
  v_c := private.open_complement(v_row.assessment_id);
  if v_c.id is not null and not (v_row.position = any (v_c.positions)) then
    raise exception 'Esta resposta está travada: o analista pediu complemento só nas perguntas %',
      array_to_string(v_c.positions, ', ');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.complement_lock() from public, anon, authenticated;

drop trigger if exists assessment_answers_complement_lock on public.assessment_answers;
create trigger assessment_answers_complement_lock
  before insert or update or delete on public.assessment_answers
  for each row execute function private.complement_lock();

drop trigger if exists answer_evidence_files_complement_lock on public.answer_evidence_files;
create trigger answer_evidence_files_complement_lock
  before insert on public.answer_evidence_files
  for each row execute function private.complement_lock();

-- Limite de arquivos por pergunta: 3, e mais 3 na pergunta com complemento pedido.
create or replace function public.answer_file_limit(p_assessment uuid, p_position int)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select 3 + case when exists (select 1 from public.assessment_complements c
                                where c.assessment_id = p_assessment and c.status = 'aberto'
                                  and p_position = any (c.positions)) then 3 else 0 end;
$$;
revoke all on function public.answer_file_limit(uuid, int) from public, anon, authenticated;

do $do$
declare
  v_src text := pg_get_functiondef('public.can_upload_evidence(text)'::regprocedure);
  v_old text := $t$|| v_q.q_position::text || '/%') < 3;$t$;
begin
  if position(v_old in v_src) = 0 then
    raise exception using message = '081: can_upload_evidence não tem o limite de 3 arquivos esperado';
  end if;
  v_src := replace(v_src, v_old,
    $t$|| v_q.q_position::text || '/%') < public.answer_file_limit(v_a.id, v_q.q_position);$t$);
  execute v_src;
end;
$do$;

-- Integração entre sistemas: travada durante o complemento.
do $do$
declare
  v_src text := pg_get_functiondef('public.vendor_set_integration(text, text[])'::regprocedure);
  v_old text := $t$raise exception 'Não há questionário aberto para este fornecedor';
  end if;$t$;
begin
  if position(v_old in v_src) = 0 then
    raise exception using message = '081: vendor_set_integration não tem o trecho esperado';
  end if;
  v_src := replace(v_src, v_old, v_old || $t$
  -- 081: com pedido de complemento aberto, a resposta de integração fica travada.
  if exists (select 1 from public.assessments a
               join public.assessment_complements c on c.assessment_id = a.id and c.status = 'aberto'
              where a.vendor_id = v_c.vendor_id and a.status in ('enviado', 'em_andamento')) then
    raise exception 'Esta resposta está travada: o analista pediu complemento só em algumas perguntas';
  end if;$t$);
  execute v_src;
end;
$do$;

-- ---------------------------------------------------------------------
-- 4. Fornecedor: mensagem para o analista, e regra de envio
-- ---------------------------------------------------------------------
create or replace function public.vendor_complement_note(p_assessment uuid, p_position int, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_a    public.assessments%rowtype;
  v_c    public.assessment_complements%rowtype;
begin
  if (public.current_vendor_contact()).id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_a := public.contact_open_assessment(p_assessment);
  if v_a.id is null then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  v_c := private.open_complement(v_a.id);
  if v_c.id is null or not (p_position = any (v_c.positions)) then
    raise exception 'Não há pedido de complemento nesta pergunta';
  end if;
  update public.assessment_complements
     set vendor_notes = case when v_note = '' then vendor_notes - p_position::text
                             else vendor_notes || jsonb_build_object(p_position::text, left(v_note, 1000)) end
   where id = v_c.id;
  update public.assessments set last_activity_at = now() where id = v_a.id;
end;
$$;
revoke all on function public.vendor_complement_note(uuid, int, text) from public, anon;
grant execute on function public.vendor_complement_note(uuid, int, text) to authenticated;

-- Perguntas do pedido que ainda não tiveram complemento: resposta igual à da
-- foto, nenhum arquivo depois do pedido e nenhuma mensagem de 10+ caracteres.
create or replace function public.complement_missing_positions(p_assessment uuid)
returns int[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p order by p), '{}')::int[]
    from public.assessment_complements c, unnest(c.positions) p
   where c.assessment_id = p_assessment and c.status = 'aberto'
     and char_length(btrim(coalesce(c.vendor_notes ->> p::text, ''))) < 10
     and not exists (select 1 from public.answer_evidence_files f
                      where f.assessment_id = c.assessment_id and f.position = p and f.created_at > c.requested_at)
     and (select jsonb_build_object('answer', x.answer, 'comment', x.comment, 'evidence_note', x.evidence_note,
                                    'na_justification', x.na_justification, 'gate_answer', x.gate_answer, 'detail', x.detail)
            from public.assessment_answers x
           where x.assessment_id = c.assessment_id and x.position = p)
         is not distinct from (c.before_answers -> p::text);
$$;
revoke all on function public.complement_missing_positions(uuid) from public, anon;
grant execute on function public.complement_missing_positions(uuid) to authenticated;

-- Ao sair de "aberto para o fornecedor": envio exige o complemento e fecha o
-- pedido como respondido; qualquer outra saída (cancelar) fecha como cancelado.
create or replace function private.assessments_close_complement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c       public.assessment_complements%rowtype;
  v_missing int[];
begin
  if old.status in ('enviado', 'em_andamento') and new.status not in ('enviado', 'em_andamento') then
    v_c := private.open_complement(new.id);
    if v_c.id is null then
      return new;
    end if;
    if new.status = 'respondido' then
      v_missing := public.complement_missing_positions(new.id);
      if cardinality(v_missing) > 0 then
        raise exception 'Falta complementar a(s) pergunta(s) %: altere a resposta, anexe um arquivo novo ou escreva uma mensagem para o analista',
          array_to_string(v_missing, ', ');
      end if;
      update public.assessment_complements set status = 'respondido' where id = v_c.id;
    else
      update public.assessment_complements set status = 'cancelado' where id = v_c.id;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.assessments_close_complement() from public, anon, authenticated;

drop trigger if exists assessments_close_complement on public.assessments;
create trigger assessments_close_complement
  before update of status on public.assessments
  for each row execute function private.assessments_close_complement();

-- ---------------------------------------------------------------------
-- 5. Portal: o questionário traz o pedido aberto (redefinida a partir da 076)
-- ---------------------------------------------------------------------
create or replace function public.vendor_assessment_open(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
                    'requested_role', v_k.requested_role, 'due_after', v_k.due_after, 'notes', v_k.vendor_notes,
                    'missing', to_jsonb(public.complement_missing_positions(v_a.id))) end,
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
$$;
revoke all on function public.vendor_assessment_open(uuid) from public, anon;
grant execute on function public.vendor_assessment_open(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Sino: "visto" (abrir o painel) separado de "lido" (clicar no aviso)
-- ---------------------------------------------------------------------
alter table public.notifications add column if not exists seen_at timestamptz;
update public.notifications set seen_at = read_at where seen_at is null and read_at is not null;

create or replace function public.my_notifications()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.vendor_contacts%rowtype;
begin
  if v_uid is null then
    return null;
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    if not public.has_mfa() then
      return null;
    end if;
    return jsonb_build_object(
      'unread', (select count(*) from public.notifications where user_id = v_uid and read_at is null),
      -- 081: o número do sino conta só o que chegou depois da última vez que o painel foi aberto.
      'new', (select count(*) from public.notifications where user_id = v_uid and read_at is null and seen_at is null),
      'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select id, kind, title, body, link, read_at, created_at from public.notifications
        where user_id = v_uid order by created_at desc limit 20) x), '[]'::jsonb));
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    return null;
  end if;
  perform public.generate_due_reminders(v_c.vendor_id);
  return jsonb_build_object(
    'unread', (select count(*) from public.notifications where contact_id = v_c.id and read_at is null),
    'new', (select count(*) from public.notifications where contact_id = v_c.id and read_at is null and seen_at is null),
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select id, kind, title, body, link, read_at, created_at from public.notifications
      where contact_id = v_c.id order by created_at desc limit 20) x), '[]'::jsonb));
end;
$$;
revoke all on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

-- Abrir o painel: tudo o que está lá passa a "visto". Não mexe em read_at.
create or replace function public.mark_notifications_seen()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.vendor_contacts%rowtype;
  v_n   integer;
begin
  if v_uid is null then
    return 0;
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    if not public.has_mfa() then
      return 0;
    end if;
    update public.notifications set seen_at = now() where user_id = v_uid and seen_at is null;
  else
    v_c := public.current_vendor_contact();
    if v_c.id is null then
      return 0;
    end if;
    update public.notifications set seen_at = now() where contact_id = v_c.id and seen_at is null;
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.mark_notifications_seen() from public, anon;
grant execute on function public.mark_notifications_seen() to authenticated;

commit;
