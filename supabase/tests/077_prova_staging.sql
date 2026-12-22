-- Prova da migração 077 na homologação (só leitura, um SELECT). Esperado: ok = true nas 4 linhas.
select 1 as linha, 'Pareceres em lote existem e não abrem para anônimo' as item,
       to_regprocedure('public.review_answers(uuid, jsonb)') is not null
       and not has_function_privilege('anon', 'public.review_answers(uuid, jsonb)', 'execute') as ok
union all
select 2, 'Lista do que falta existe e não abre para anônimo',
       to_regprocedure('public.assessment_pending_review_positions(uuid)') is not null
       and not has_function_privilege('anon', 'public.assessment_pending_review_positions(uuid)', 'execute')
union all
select 3, 'A trava do Concluir conta a mesma lista',
       pg_get_functiondef('public.assessment_pending_reviews(uuid)'::regprocedure) like '%private.pending_review_positions%'
union all
select 4, 'A lista mantém a regra G-03 (N/A de entrada pede parecer em qualquer tier)',
       pg_get_functiondef('private.pending_review_positions(uuid)'::regprocedure) like '%it.gate_question is not null%'
order by 1;
