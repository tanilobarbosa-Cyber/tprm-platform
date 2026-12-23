-- =====================================================================
-- Migração 082 (UX-14c): o pedido de complemento tem uma nota para cada
-- pergunta, escrita na própria linha da tabela.
--
-- Antes (081): o analista marcava as perguntas na tabela e escrevia um único
-- motivo num quadro separado, longe delas. No teste de tela de 22/12/2026 o
-- Tanilo achou difícil, e o fornecedor recebia um texto geral para interpretar.
-- Mercado: ServiceNow TPRM (Follow up + comentário em cada pergunta), Scrut e
-- Vanta (comentário por pergunta) fazem o pedido dentro da pergunta.
--
-- Agora:
--  1) assessment_complements.position_notes: {"3": "o que falta na 3", ...}.
--     Faz parte do pedido e não muda depois (gatilho de guarda redefinido).
--  2) request_complement(avaliação, notas, prazo): as perguntas são as chaves
--     das notas; cada nota tem de 10 a 500 caracteres. O motivo geral (reason,
--     também usado em return_reason e no aviso) passa a ser montado das notas:
--     "P3: ... · P7: ...". A versão antiga (perguntas + motivo único) sai, para
--     não haver dois caminhos.
--  3) O portal recebe as notas em complement.position_notes.
-- Funções redefinidas a partir da versão mais recente: 081.
-- =====================================================================

begin;

alter table public.assessment_complements
  add column if not exists position_notes jsonb not null default '{}'::jsonb;
alter table public.assessment_complements
  drop constraint if exists assessment_complements_position_notes_object;
alter table public.assessment_complements
  add constraint assessment_complements_position_notes_object check (jsonb_typeof(position_notes) = 'object');

-- Guarda (081) com a coluna nova entre os campos que não mudam.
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
$$;
revoke all on function private.assessment_complements_guard() from public, anon, authenticated;

drop function if exists public.request_complement(uuid, int[], text, date);

create or replace function public.request_complement(p_assessment uuid, p_notes jsonb, p_due date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a      public.assessments%rowtype;
  v_notes  jsonb;
  v_pos    smallint[];
  v_reason text;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_due    date;
  v_bad    int;
  v_id     uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode pedir complemento';
  end if;
  if p_notes is null or jsonb_typeof(p_notes) <> 'object' or p_notes = '{}'::jsonb then
    raise exception 'Marque pelo menos uma pergunta para o complemento';
  end if;
  if exists (select 1 from jsonb_each(p_notes) e
              where e.key !~ '^[1-9][0-9]{0,2}$' or jsonb_typeof(e.value) <> 'string') then
    raise exception 'Pergunta inexistente no questionário';
  end if;
  -- Notas sem espaços nas pontas (a chave já é o número da pergunta, sem zero à esquerda).
  select jsonb_object_agg(e.key, btrim(e.value #>> '{}')) into v_notes from jsonb_each(p_notes) e;
  select p into v_bad from (
    select e.key::int as p from jsonb_each_text(v_notes) e
     where char_length(e.value) < 10 or char_length(e.value) > 500 order by 1 limit 1) s;
  if v_bad is not null then
    raise exception 'Pergunta %: diga o que falta em 10 a 500 caracteres', v_bad;
  end if;
  select array_agg(k::smallint order by k::int) into v_pos from jsonb_object_keys(v_notes) k;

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
  select left(string_agg('P' || p || ': ' || (v_notes ->> p::text), ' · ' order by p), 1000)
    into v_reason from unnest(v_pos) p;

  insert into public.assessment_complements (assessment_id, positions, reason, position_notes, requested_by,
                                             requested_role, due_before, due_after, before_answers)
  values (v_a.id, v_pos, v_reason, v_notes, auth.uid(), coalesce(public.app_role(), 'analyst'),
          v_a.due_date, v_due,
          coalesce((select jsonb_object_agg(x.position::text, jsonb_build_object(
                      'answer', x.answer, 'comment', x.comment, 'evidence_note', x.evidence_note,
                      'na_justification', x.na_justification, 'gate_answer', x.gate_answer, 'detail', x.detail))
                      from public.assessment_answers x
                     where x.assessment_id = v_a.id and x.position = any (v_pos)), '{}'::jsonb))
  returning id into v_id;

  update public.assessments
     set status = 'em_andamento', submitted_at = null, due_date = v_due,
         return_reason = v_reason, returned_at = now(), returned_by = auth.uid()
   where id = v_a.id;

  perform public.notify_vendor(v_a.vendor_id, 'questionario_devolvido',
    case when cardinality(v_pos) = 1 then 'Complemento pedido em 1 pergunta'
         else 'Complemento pedido em ' || cardinality(v_pos) || ' perguntas' end,
    'Pedido: ' || left(v_reason, 470), v_a.id);
  return v_id;
end;
$$;
revoke all on function public.request_complement(uuid, jsonb, date) from public, anon;
grant execute on function public.request_complement(uuid, jsonb, date) to authenticated;

-- Portal (081) com as notas por pergunta do pedido aberto.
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
                    'requested_role', v_k.requested_role, 'due_after', v_k.due_after, 'notes', v_k.vendor_notes, 'position_notes', v_k.position_notes,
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


commit;
