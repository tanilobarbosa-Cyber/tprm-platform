-- 095 (UX-17i1, página 45): uma correção do plano de ação, aberta pelo contato do fornecedor.
--
-- O que sai daqui, e só isto: a correção, a pergunta que a originou com a resposta DO PRÓPRIO fornecedor,
-- os arquivos dele e o histórico (o que aconteceu e quando). Nunca sai: severidade, parecer do analista,
-- descrição interna do achado, risco ligado, nome ou e-mail de quem é da equipe.
-- Mesmo alcance da vendor_dashboard: só o fornecedor da pessoa, só ação visível a ele e não cancelada.
create or replace function public.vendor_action_open(p_action uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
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
    'evidence_note', v_a.evidence_note, 'submitted_at', v_a.submitted_at, 'validated_at', v_a.validated_at,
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
$$;
revoke all on function public.vendor_action_open(uuid) from public, anon;
grant execute on function public.vendor_action_open(uuid) to authenticated;
