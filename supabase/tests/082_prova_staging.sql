-- Prova da migração 082 na homologação (só leitura, um SELECT). Esperado: ok = true nas 5 linhas.
select 1 as linha, 'Pedido de complemento guarda uma nota por pergunta' as item,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'assessment_complements' and column_name = 'position_notes') as ok
union all
select 2, 'Pedir complemento com notas existe e não abre para anônimo',
       to_regprocedure('public.request_complement(uuid, jsonb, date)') is not null
       and not has_function_privilege('anon', 'public.request_complement(uuid, jsonb, date)', 'execute')
union all
select 3, 'A versão antiga (motivo único) saiu',
       to_regprocedure('public.request_complement(uuid, int[], text, date)') is null
union all
select 4, 'A nota não muda depois do pedido',
       pg_get_functiondef('private.assessment_complements_guard()'::regprocedure) like '%old.position_notes%'
union all
select 5, 'O portal do fornecedor recebe as notas',
       pg_get_functiondef('public.vendor_assessment_open(uuid)'::regprocedure) like '%position_notes%'
order by 1;
