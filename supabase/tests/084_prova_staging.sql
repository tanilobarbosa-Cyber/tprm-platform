-- Prova da migração 084 na homologação (só leitura, um SELECT). Esperado: ok = true nas 5 linhas.
select 1 as linha, 'Tabela de avisos por e-mail com RLS forçada' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.email_preferences'::regclass) as ok
union all
select 2, 'A mudança vai para a trilha de auditoria',
       exists (select 1 from pg_trigger where tgrelid = 'public.email_preferences'::regclass and tgname = 'email_preferences_audit')
union all
select 3, 'A fila de e-mail pula o tipo desligado (o sino continua)',
       pg_get_functiondef('public.claim_email_outbox(text,integer)'::regprocedure) like '%email_preferences%'
union all
select 4, 'Gravar só pela função (sem insert direto)',
       not has_table_privilege('authenticated', 'public.email_preferences', 'insert')
union all
select 5, 'Fechado para anônimo',
       not has_function_privilege('anon', 'public.set_email_preferences(text[])', 'execute')
order by 1;
