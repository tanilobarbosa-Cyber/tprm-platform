-- Prova da migração 066 (D1 2.3: ficha da decisão lida da foto) na homologação. Só lê; um único SELECT.
-- Esperado: todas as linhas com ok = true. A linha 6 só conta (informativa).
select item, valor, ok from (
  select 1 as ord, 'decisão guarda nome e papel de quem decidiu e de quem aprovou' as item,
         (select string_agg(column_name, ', ' order by column_name) from information_schema.columns
           where table_schema = 'public' and table_name = 'vendor_decisions'
             and column_name in ('decided_by_name', 'decided_by_role', 'approved_by_name')) as valor,
         (select count(*) = 3 from information_schema.columns
           where table_schema = 'public' and table_name = 'vendor_decisions'
             and column_name in ('decided_by_name', 'decided_by_role', 'approved_by_name')) as ok
  union all
  select 2, 'decisão nova grava quem decidiu e os achados abertos na foto',
         (pg_get_functiondef('public.vendor_decisions_stamp_model()'::regprocedure) like '%findings_open%')::text,
         pg_get_functiondef('public.vendor_decisions_stamp_model()'::regprocedure) like '%findings_open%'
           and pg_get_functiondef('public.vendor_decisions_stamp_model()'::regprocedure) like '%decided_by_name%'
  union all
  select 3, 'aprovação grava o nome de quem aprovou',
         (pg_get_functiondef('public.vendor_decisions_approver_role()'::regprocedure) like '%approved_by_name%')::text,
         pg_get_functiondef('public.vendor_decisions_approver_role()'::regprocedure) like '%approved_by_name%'
  union all
  select 4, 'nomes gravados não mudam (trava da decisão)',
         (pg_get_functiondef('public.vendor_decisions_immutable()'::regprocedure) like '%decided_by_name%')::text,
         pg_get_functiondef('public.vendor_decisions_immutable()'::regprocedure) like '%decided_by_name%'
  union all
  select 5, 'ficha da decisão disponível para a equipe, não para anônimo',
         (has_function_privilege('authenticated', 'public.decision_sheet(uuid)', 'execute'))::text,
         has_function_privilege('authenticated', 'public.decision_sheet(uuid)', 'execute')
           and not has_function_privilege('anon', 'public.decision_sheet(uuid)', 'execute')
  union all
  select 6, 'decisões anteriores à 066 (a ficha mostra o nome atual, marcado)',
         (select count(*) from public.vendor_decisions where decided_by_name is null)::text,
         true
) t order by ord;
