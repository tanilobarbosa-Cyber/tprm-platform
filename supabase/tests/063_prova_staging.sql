-- Prova da migração 063 (U16: travas sem flag de sessão) na homologação. Só lê; um único SELECT.
-- Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'nenhuma função do app lê ou grava flag de sessão (app.* / tprm.*)' as item,
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.prosrc ~ '(current_setting|set_config)\(''(app|tprm)\.')::text as valor,
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.prosrc ~ '(current_setting|set_config)\(''(app|tprm)\.') = 0 as ok
  union all
  select 2, 'nenhuma trava libera por "sem usuário" (fora log_access, que nega)',
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname <> 'log_access'
             and p.prosrc ~ 'auth\.uid\(\) is (not )?null')::text,
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname <> 'log_access'
             and p.prosrc ~ 'auth\.uid\(\) is (not )?null') = 0
  union all
  select 3, 'API (anon e authenticated) não grava a marca de operação',
         (has_function_privilege('authenticated', 'private.op_set(text,text,boolean)', 'execute')
          or has_function_privilege('anon', 'private.op_set(text,text,boolean)', 'execute')
          or has_table_privilege('authenticated', 'private.op_flags', 'insert')
          or has_table_privilege('anon', 'private.op_flags', 'insert'))::text,
         not (has_function_privilege('authenticated', 'private.op_set(text,text,boolean)', 'execute')
          or has_function_privilege('anon', 'private.op_set(text,text,boolean)', 'execute')
          or has_table_privilege('authenticated', 'private.op_flags', 'insert')
          or has_table_privilege('anon', 'private.op_flags', 'insert'))
  union all
  select 4, 'flag antiga ligada por set_config não liga a marca',
         coalesce(private.op_get('app.acceptance_ok'), '(desligada)'),
         private.op_get('app.acceptance_ok') is null
    from (select set_config('app.acceptance_ok', 'on', true)) s
  union all
  select 5, 'SQL Editor segue como caminho confiável',
         private.trusted_backend()::text, private.trusted_backend()
  union all
  select 6, 'marcas que sobraram de transações terminadas',
         (select count(*) from private.op_flags where pg_xact_status(xid) is distinct from 'in progress')::text,
         (select count(*) from private.op_flags where pg_xact_status(xid) is distinct from 'in progress') = 0
) t order by ord;
