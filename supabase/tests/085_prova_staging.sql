-- Prova da migração 085 na homologação (só leitura, um SELECT). Esperado: ok = true nas 5 linhas.
select 1 as linha, 'Liberações de app com RLS forçada e na trilha' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.mfa_resets'::regclass)
       and exists (select 1 from pg_trigger where tgrelid = 'public.mfa_resets'::regclass and tgname = 'mfa_resets_audit') as ok
union all
select 2, 'Liberação não é alterada nem apagada',
       exists (select 1 from pg_trigger where tgrelid = 'public.mfa_resets'::regclass and tgname = 'mfa_resets_no_change')
union all
select 3, 'Avisos novos de ajuda no acesso aceitos',
       pg_get_constraintdef((select oid from pg_constraint where conname = 'notifications_kind_check')) like '%ajuda_acesso%app_liberado%'
union all
select 4, 'A função consegue apagar o app e encerrar sessões',
       has_table_privilege((select pg_get_userbyid(proowner) from pg_proc where proname = 'reset_member_mfa'), 'auth.mfa_factors', 'delete')
       and has_table_privilege((select pg_get_userbyid(proowner) from pg_proc where proname = 'reset_member_mfa'), 'auth.sessions', 'delete')
union all
select 5, 'Fechado para anônimo',
       not has_function_privilege('anon', 'public.request_access_help()', 'execute')
       and not has_function_privilege('anon', 'public.reset_member_mfa(uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.member_access_info()', 'execute')
order by 1;
