-- =====================================================================
-- Migração 076 (UX-1, item 4 da revisão de UX): devolver o questionário ao
-- fornecedor exige motivo.
--
-- Antes: "Devolver ao fornecedor" só mudava o status. O fornecedor não sabia o
-- que corrigir e a trilha não dizia por que a avaliação voltou.
-- Mercado: ServiceNow VRM e OneTrust pedem comentário ao devolver ("send back",
-- "request more information"), e o comentário chega ao fornecedor.
--
-- Agora:
--  1) assessments ganha return_reason, returned_at e returned_by (a trilha de
--     auditoria grava a mudança pelo gatilho que já existe em assessments);
--  2) review_assessment(..., 'devolver') é recusado: devolver só por
--     return_assessment(id, motivo), com motivo de 10 a 1000 caracteres;
--  3) o fornecedor recebe aviso no portal e por e-mail (notifications, tipo
--     questionario_devolvido) com o motivo, e vê o motivo no questionário.
-- =====================================================================

begin;

alter table public.assessments
  add column if not exists return_reason text check (char_length(return_reason) between 10 and 1000),
  add column if not exists returned_at   timestamptz,
  add column if not exists returned_by   uuid references auth.users (id);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido'));

-- review_assessment: o passo 'devolver' sai daqui (exige motivo, ver abaixo).
do $do$
declare
  v_src text := pg_get_functiondef('public.review_assessment(uuid, text)'::regprocedure);
begin
  if position('elsif p_step = ''devolver'' then' in v_src) = 0 then
    raise exception using message = '076: review_assessment não tem o passo devolver esperado';
  end if;
  v_src := regexp_replace(v_src,
    'elsif p_step = ''devolver'' then\s*update public\.assessments set status = ''em_andamento'', submitted_at = null\s*where id = p_assessment and status in \(''respondido'', ''em_revisao''\);',
    $r$elsif p_step = 'devolver' then
    raise exception 'Para devolver ao fornecedor, informe o motivo';$r$);
  if position('informe o motivo' in v_src) = 0 then
    raise exception using message = '076: não consegui trocar o passo devolver';
  end if;
  execute v_src;
end;
$do$;

create or replace function public.return_assessment(p_assessment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_a public.assessments%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'Motivo da devolução: escreva pelo menos 10 caracteres dizendo o que o fornecedor deve corrigir';
  end if;
  update public.assessments
     set status = 'em_andamento', submitted_at = null,
         return_reason = left(v_reason, 1000), returned_at = now(), returned_by = auth.uid()
   where id = p_assessment and status in ('respondido', 'em_revisao')
  returning * into v_a;
  if v_a.id is null then
    raise exception 'Esta avaliação não está no status certo para este passo';
  end if;
  perform public.notify_vendor(v_a.vendor_id, 'questionario_devolvido',
    'Questionário devolvido para correção',
    'Motivo: ' || left(v_reason, 480), v_a.id);
end;
$$;
revoke all on function public.return_assessment(uuid, text) from public, anon;
grant execute on function public.return_assessment(uuid, text) to authenticated;

create or replace function public.vendor_assessment_open(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.assessments%rowtype;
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
