-- =====================================================================
-- Migração 083 (UX-14d, achado da homologação da UX-14c em 23/12/2026):
-- o Início do portal do fornecedor mostra o questionário devolvido e o
-- complemento pedido.
--
-- Antes: com um complemento aberto, o questionário aparecia como "Em
-- preenchimento" e o cartão "Devolvidas pelo analista" mostrava 0 (contava só
-- as ações do plano). Mercado: no ServiceNow TPRM o questionário devolvido
-- aparece para o terceiro com o estado "Follow up requested".
--
-- Agora vendor_dashboard (redefinida a partir da 011, a mais recente) traz,
-- em cada questionário aberto, 'returned' (devolvido pelo analista, 076) e
-- 'complement_positions' (perguntas do complemento aberto, 081/082).
-- Só leitura: nada muda no banco.
-- =====================================================================

begin;

create or replace function public.vendor_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
               'return_note', case when r.status = 'em_andamento' then r.validation_note end)
             order by r.due_date)
      from public.remediation_actions r
      where r.vendor_id = v_c.vendor_id and r.visible_to_vendor and r.status <> 'cancelada'), '[]'::jsonb));
end;
$$;

revoke all on function public.vendor_dashboard() from public, anon;
grant execute on function public.vendor_dashboard() to authenticated;

commit;
