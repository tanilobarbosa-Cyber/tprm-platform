-- Prova da migração 076 na homologação (só leitura, um SELECT). Esperado: ok = true nas 5 linhas.
select 1 as linha, 'Avaliação guarda motivo, data e autor da devolução' as item,
       (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'assessments'
          and column_name in ('return_reason', 'returned_at', 'returned_by')) as ok
union all
select 2, 'Devolver sem motivo pelo caminho antigo é recusado',
       pg_get_functiondef('public.review_assessment(uuid, text)'::regprocedure) like '%Para devolver ao fornecedor, informe o motivo%'
union all
select 3, 'Função de devolver com motivo existe e não abre para anônimo',
       to_regprocedure('public.return_assessment(uuid, text)') is not null
       and not has_function_privilege('anon', 'public.return_assessment(uuid, text)', 'execute')
union all
select 4, 'Aviso ao fornecedor aceita o tipo questionário devolvido',
       (select pg_get_constraintdef(oid) like '%questionario_devolvido%' from pg_constraint where conname = 'notifications_kind_check')
union all
select 5, 'Questionário do fornecedor mostra o motivo',
       pg_get_functiondef('public.vendor_assessment_open(uuid)'::regprocedure) like '%return_reason%'
order by 1;
