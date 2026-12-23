-- Prova da migração 083 na homologação (só leitura, um SELECT). Esperado: ok = true nas 3 linhas.
select 1 as linha, 'O Início do portal traz o complemento pedido' as item,
       pg_get_functiondef('public.vendor_dashboard()'::regprocedure) like '%complement_positions%' as ok
union all
select 2, 'O Início do portal traz o questionário devolvido',
       pg_get_functiondef('public.vendor_dashboard()'::regprocedure) like '%''returned''%'
union all
select 3, 'Continua fechado para anônimo',
       not has_function_privilege('anon', 'public.vendor_dashboard()', 'execute')
order by 1;
