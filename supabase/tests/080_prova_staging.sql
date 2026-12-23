-- Prova da migração 080 na homologação (só leitura, um SELECT). Esperado: ok = true nas 4 linhas.
select 1 as linha, 'Tabela das exportações com RLS forçada' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.trail_exports'::regclass) as ok
union all
select 2, 'Exportação não se altera nem se apaga',
       (select count(*) from pg_trigger where tgrelid = 'public.trail_exports'::regclass and not tgisinternal
          and tgname in ('trail_exports_no_update_delete', 'trail_exports_no_truncate', 'trail_exports_audit')) = 3
union all
select 3, 'Só quem entra no app chama a função de exportar (anônimo não)',
       to_regprocedure('public.log_trail_export(jsonb, integer)') is not null
       and not has_function_privilege('anon', 'public.log_trail_export(jsonb, integer)', 'execute')
union all
select 4, 'Ninguém grava direto na tabela pela API',
       not has_table_privilege('authenticated', 'public.trail_exports', 'insert')
       and not has_table_privilege('anon', 'public.trail_exports', 'select')
order by 1;
