-- =====================================================================
-- Migração 077 (UX-2, itens 2 e 13 da revisão de UX): pareceres em lote e
-- lista dos pareceres que faltam.
--
-- Antes: cada parecer de evidência tinha o próprio botão. Quem revisava 30
-- perguntas clicava 30 vezes, e um erro no meio apagava o que estava
-- digitado nas outras linhas. "Concluir" recusado dizia só quantos pareceres
-- faltavam, sem dizer quais.
-- Mercado: OneTrust e ServiceNow VRM revisam o questionário numa tela só,
-- com um "Salvar" para todas as respostas; a lista de pendências leva a
-- cada item.
--
-- Agora:
--  1) review_answers(avaliação, itens) grava vários pareceres numa transação
--     só: se um for recusado, nenhum é gravado, e a mensagem diz qual pergunta.
--     Cada item passa pela mesma review_answer (mesmas regras e trilha).
--  2) assessment_pending_review_positions(avaliação) devolve as perguntas que
--     ainda precisam de parecer para concluir. A contagem que trava o
--     "Concluir" (assessment_pending_reviews) passa a usar a mesma lista,
--     então a tela e a trava nunca divergem.
-- =====================================================================

begin;

create or replace function private.pending_review_positions(p_assessment uuid)
returns int[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(it.position order by it.position), '{}')
    from public.assessments a
    join public.vendors v on v.id = a.vendor_id
    join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id
    join public.assessment_answers ans on ans.assessment_id = a.id and ans.position = it.position
    left join public.answer_reviews rv on rv.assessment_id = a.id and rv.position = it.position
   where a.id = p_assessment
     and rv.verdict is null
     and (
       (ans.answer in ('sim', 'parcial') and not public.item_accepts_na(a.id, it.position))
       or (coalesce(v.tier, 1) in (1, 2) and ans.answer in ('sim', 'parcial', 'na'))
       -- 072 (G-03): no Tier 3 o N/A da pergunta de entrada também precisa do parecer na_aceito/na_recusado
       or (ans.answer = 'na' and (it.gate_question is not null or not public.item_accepts_na(a.id, it.position)))
     );
$$;
revoke all on function private.pending_review_positions(uuid) from public, anon, authenticated;

-- A trava do "Concluir" (053, com a regra G-03 da 072) conta a mesma lista.
create or replace function public.assessment_pending_reviews(p_assessment uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select cardinality(private.pending_review_positions(p_assessment));
$$;
revoke all on function public.assessment_pending_reviews(uuid) from public, anon, authenticated;

create or replace function public.assessment_pending_review_positions(p_assessment uuid)
returns int[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  return private.pending_review_positions(p_assessment);
end;
$$;
revoke all on function public.assessment_pending_review_positions(uuid) from public, anon;
grant execute on function public.assessment_pending_review_positions(uuid) to authenticated;

-- Vários pareceres numa transação: tudo ou nada.
create or replace function public.review_answers(p_assessment uuid, p_items jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_pos  int;
  v_n    int := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'Pareceres em lote: lista inválida';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pos := (v_item->>'position')::int;
    begin
      perform public.review_answer(p_assessment, v_pos, v_item->>'verdict', v_item->>'note');
    exception when others then
      raise exception 'Pergunta %: %', v_pos, sqlerrm;
    end;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.review_answers(uuid, jsonb) from public, anon;
grant execute on function public.review_answers(uuid, jsonb) to authenticated;

commit;
